# Clarion: product explanation (end to end)

Live: https://clarion.saffaahmad.com · Track 02 Research · Theme: Harnessing (tools, memory, loops, guardrails) · `roadtoycmu`

This file explains the whole product for anyone reviewing the repository: the problem, what Clarion does, every feature, how the harness is built, how we checked it, and where each piece lives in the code.

---

## 1. The problem

Founders and product managers decide prices on gut feel. Surveys are slow, expensive and biased. A new wave of AI "synthetic customer" tools answer in seconds, but nobody can tell whether those simulated customers behave anything like real ones. A model that is never checked against reality cannot tell you when it is wrong, and a confident wrong answer about pricing costs real revenue and real customers.

**Our claim:** a simulated crowd is only useful if it is falsifiable. Before it advises anyone, it must predict something that already happened, be scored against reality, and correct for the error it measured.

## 2. What Clarion is

Clarion is a customer simulator for price changes that has to prove itself first. You describe a price change (product, current price, new price, unit, what changes). Before answering, Clarion:

1. builds a crowd of simulated customers only from real public comments,
2. makes that crowd predict a **real past price change** (Heroku ending its free plan in Aug 2022, or Docker ending free team orgs in Mar 2023) with the company name and dates hidden,
3. scores the prediction against what real customers actually said afterwards,
4. stores that error per customer segment in memory,
5. runs your decision through the same crowd at three price points and corrects each answer with the stored error,
6. gives a recommendation with an A/B test plan, or **abstains** when the evidence is too thin,
7. takes your real A/B result back into memory so the next run is better calibrated.

The UI shows the whole harness working live: every stage, model call, fallback, cache hit and guardrail decision, next to what the bare model says when asked the same question with no harness.

## 3. The result that matters

The raw LLM crowd was confidently wrong: **53 points off** on Heroku (it said 59% of customers would be fine with losing the free plan; real customers: 6%) and **57 points off** on Docker, wrong in the same direction both times.

Because the error is consistent, it can be learned. Out-of-sample check: correct each backtest using **only the other backtest's** stored errors:

| Held-out change | Raw crowd error | Corrected with the other case's errors |
|---|---|---|
| Docker ends free team orgs (2023) | 57 pts | **7 pts** |
| Heroku ends free plan (2022) | 53 pts | **12 pts** |

Example decision (raise a managed Postgres plan from $25 to $39 a month): the bare model guesses "15-25% churn" with no sources. Clarion: about **44% would cancel after correction** (32% raw), enterprise segment excluded for too little evidence, verdict **hold at $25** with a test plan.

## 4. User flow and features

**Input (left column).** Three example decisions (Remove the free tier: $0 to $7; Raise the Pro plan: $25 to $39; Charge per seat: $9 to $15 per user), or any custom product, prices, unit and details. Choose which real past change the crowd must prove itself on (Heroku or Docker). Run and Stop buttons.

**Stage rail.** Seven steps, each labelled with the harness part doing the work: Collect evidence (tool, date check) → Build the crowd (tool, cite-or-reject) → Backtest a past change (loop, brand mask) → Read what really happened (tool) → Measure the error (memory) → Test your decision (loop, memory) → Prescribe or abstain (guardrail).

**Main panel, in order.**
- *Evidence:* real Hacker News quotes written before the change, dated and linked to the source; usernames removed.
- *The crowd:* one dot per verified persona, grouped into hobbyists, startups and enterprises, coloured by reaction (would cancel / annoyed but stays / fine). Hover a dot to see the persona, its reaction, and the exact quotes its beliefs come from, each with a source link. Toggle between reactions to the past change and to your change.
- *The past change, with the name hidden:* exactly what the crowd was shown.
- *Backtest chart:* predicted vs real reaction mix, overall and per segment, the error in points, and whether each segment has enough real reactions to be trusted. Below it, the out-of-sample holdout panel.
- *Your change:* three tested prices (full change, 60% and 30% of it), each with the corrected mix and a tick showing the raw, uncorrected cancel share, plus a confidence badge (Calibrated / Low confidence / Abstained).
- *What to do next:* verdict (ship / ship a smaller change / hold), headline, rationale grounded in named personas, an A/B test plan (cohort, duration, metric, stop rule), and a draft customer announcement with a copy button. Or "Not enough evidence to advise you" when it abstains.
- *Why the harness matters:* side by side, the bare model's answer (one prompt, no evidence) vs Clarion's.
- *Teach the crowd:* enter the real result of your A/B test per segment; it is saved to memory.

**Trace panel (right).** Live log of every model call (model used, time, cache hit or live, every fallback and its reason) and every guardrail decision (passed or blocked, with the reason).

**Header.** Memory status (backtests and A/B results stored) and the bias probe result.

## 5. The harness (Agent = Model + Harness)

The model sits behind one adapter. Everything else is harness, in its own folders.

```
src/model/gemini.ts           the engine: fallback chain, retry/backoff, schema-repair loop, timeouts, disk cache
src/harness/tools/            evidence loader, crowd builder, crowd simulator, answer-key labeller, prescriber, bare model
src/harness/guardrails/       cite-or-reject, date check, brand mask, fairness filter, abstain thresholds
src/harness/memory/           calibration memory (data/memory/calibration.json) and the correction maths
src/harness/loop/pipeline.ts  the loop: runs the seven stages and streams every event
src/harness/evals/            counterfactual bias probe
src/app/api/run               Server-Sent Events stream of the loop (Stop cancels it)
src/app/api/feedback          A/B results into memory
src/components/               the UI that makes the harness visible
```

### Tools
Each stage is a typed function with a Zod schema for its output.
- `tools/evidence.ts` loads the case file (Hacker News comments fetched by `scripts/fetch-hn.mjs` from the public Algolia API) and selects evidence.
- `tools/crowd.ts` builds 48 personas in **one** batched call, each belief citing a comment id and an exact quote.
- `tools/simulate.ts` simulates the whole crowd at every price point in **one** batched call (never one call per persona), with a coverage check that every persona answered.
- `tools/labeler.ts` labels comments from the 60 days after the change into the same three reactions and segments (the answer key), on the cheaper Flash Lite tier.
- `tools/prescribe.ts` writes the plan, and asks the bare model the same question for the contrast.

### Memory
`data/memory/calibration.json` stores every backtest (per-segment predicted mix, real mix, error, sample size) and every A/B result. `memory/calibration.ts` turns it into an evidence-weighted bias per segment: correction = predicted − bias, clipped and renormalised. A/B results count double (they measure behaviour, not stated opinion). `holdoutChecks` runs the out-of-sample test shown in the UI.

### Loop
Evidence → crowd → backtest → answer key → calibrate → decide → prescribe, as an async generator that streams each event to the browser. Inside the model adapter there are smaller loops:
- **Schema-repair loop:** if output fails validation, it is resent with the validator's error attached.
- **Fallback chain with backoff:** `gemini-3-flash-preview → 3.8-flash → 3.6-flash → 3.5-flash-lite → 3.1-flash-lite`. A daily-quota 429 moves straight to the next model, an overloaded model is skipped after its second 503, and each attempt has a timeout so the chain finishes inside the serverless limit.
- **Feedback loop:** A/B results flow into memory and change the next run's correction.
- **Cache:** every successful call is cached by a hash of its full input, so recorded runs replay without a key and are reproducible.

### Guardrails
- **Cite-or-reject** (`guardrails/citations.ts`): a belief whose quote is not found verbatim in the cited comment is dropped and logged; a persona with no surviving belief is dropped.
- **Date check** (`guardrails/evidence.ts`): crowd evidence must predate the change (hard failure otherwise), and every citation is re-checked.
- **Leakage guard / brand mask:** brand names are replaced and the past change is described without company or date, so the model reacts to the change, not its memory of the headlines.
- **Fairness filter** (`guardrails/fairness.ts`): personas are described only by how they use the product. Any text mentioning gender, age, race, religion, caste, nationality, region or disability is rejected.
- **Abstain** (`guardrails/abstain.ts`): a segment with fewer than 8 real reactions is not corrected or advised on. Without two solid, agreeing backtests (or with fewer than 30 real reactions) it is low confidence. If most of the crowd sits in segments with too little evidence, Clarion says "not enough evidence" instead of a plan.
- **Prescription check:** the model writes the plan, but the harness computes the verdict from the numbers. A plan whose verdict disagrees, or that cites persona ids that don't exist, is rejected.
- **Human in control:** every run streams and can be stopped. Clarion never posts, sends or spends anything.

## 6. How we checked it for bias

`src/harness/evals/biasProbe.ts` runs a counterfactual test: the same verified crowd reacts to the same change four times, and only an injected personal trait differs (none; a woman in India; a man in the United States; a 58-year-old in Nigeria). The mix must not move by more than 10 points. **Result: passed, max shift 5 points** (44 personas, Heroku backtest), stored in `data/evals/bias-probe.json` and shown in the app header.

## 7. Reliability and error handling

- Every failure shows a plain message with a **Run again** button, never a broken page: network loss, server errors, a stream cut off mid-run, every model busy or out of quota, or a missing key for a new input.
- Stopped or failed runs never leave a step spinning.
- Malformed stream events are skipped; both API routes validate input with Zod and return clear 400s.
- The app has error and 404 pages.
- The repo ships the fetched evidence, cached model outputs and calibration memory, so the three example decisions replay end to end with no API key. Any new input runs live.

## 8. Honest limits

- Online commenters skew vocal and negative, and Clarion predicts **stated** reactions, not measured churn. The backtest error and real A/B results are how it corrects for both.
- Two backtest cases, both developer platforms. Advice for very different markets should be treated as low confidence until that market has its own backtest.
- Answer-key labels come from a model (Flash Lite), not humans.
- On the free Gemini tier, a new custom input can take 40 seconds to a few minutes; the examples replay in seconds.

## 9. Run it

```bash
npm install
cp .env.example .env.local   # add GEMINI_API_KEY (free tier works)
npm run dev                  # http://localhost:3000
npm run fetch:data           # optional: re-fetch Hacker News evidence (no key needed)
npm run precompute           # optional: run every example and the bias probe, warming the cache
```

Stack: Next.js 16, React 19, TypeScript, Tailwind CSS 4, Zod 4, Motion, Google Gemini API (free tier), Hacker News Algolia API. Built on 2 Dec 2026 during RTY Buildathon #2 with Claude Code as the coding agent. See also `README.md`.
