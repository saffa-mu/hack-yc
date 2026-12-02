# Clarion

**Test a price change on simulated customers that first had to predict a real one.**

- **Live:** https://clarion.saffaahmad.com
- **Demo video:** _link added after recording_
- **Track:** 02 · Research
- **Team:** Dark Horse (solo: Saffa Ahmad)
- RTY Buildathon #2 · `roadtoycmu`
- **Full product explanation:** [PRODUCT.md](PRODUCT.md)

---

## The problem

Founders and product managers set prices on gut feel. Surveys are slow and biased. AI "synthetic customer" tools answer instantly and confidently, but nobody can tell whether those simulated customers behave anything like real ones. A model that is never checked against reality cannot tell you when it is wrong.

## What Clarion does

Before it advises you, Clarion makes its simulated crowd **predict a price change that already happened**, then scores the prediction against what real customers said afterwards:

1. **Collect evidence.** Real public Hacker News comments about a product, written in the year *before* a real price change (Heroku ending its free plan, Aug 2022; Docker ending free team orgs, Mar 2023).
2. **Build the crowd.** 48 personas in one batched model call. Every belief must quote a real comment word for word.
3. **Backtest.** The crowd reacts to the past change with the company name and dates hidden: cancel, annoyed but stays, or fine.
4. **Answer key.** Comments written in the 60 days *after* the change are labelled into the same three reactions.
5. **Measure the error.** Predicted vs real, overall and per segment (hobbyists, startups, enterprises), saved to calibration memory.
6. **Your decision.** The same crowd reacts to your change at three price points; each segment's stored error corrects the result.
7. **Prescribe or abstain.** A recommended price, the segment most at risk, an A/B test plan and a draft announcement, or a plain "not enough evidence" when calibration is too weak.
8. **Feedback.** Enter the real result of your A/B test; it goes into memory and corrects the next run (weighted above stated reactions, because it measures behaviour).

The UI shows every stage, model call, fallback, cache hit and guardrail decision as it happens, next to what the bare model says when asked the same question with no harness.

## The hardest part: making a simulated crowd falsifiable

Raw LLM crowds are confidently wrong. On the Heroku backtest our raw crowd said 59% of customers would be fine with losing the free plan; real customers said 6%. It was **53 points off**. On Docker it was **57 points off**, and wrong in the same direction (too optimistic about hobbyists and startups).

Because the error is consistent, it can be measured and corrected per segment, but only if the correction generalises. So the harness runs an **out-of-sample check**: it corrects each backtest using only the *other* backtest's stored errors.

| Held-out change | Raw crowd error | Corrected with the other case's errors |
|---|---|---|
| Docker ends free team orgs (2023) | 57 pts | **7 pts** |
| Heroku ends free plan (2022) | 53 pts | **12 pts** |

Confidence is then about evidence, not raw error. A segment needs at least 8 real reactions to be corrected at all, and two solid, agreeing measurements to be called "calibrated". Enterprises had only 2–3 real reactions in each case, so Clarion refuses to correct them and says so.

## The harness

Agent = Model + Harness. The model is behind one adapter; everything else is harness, and it lives in its own folders:

```
src/model/gemini.ts          the engine: fallback chain, retry/backoff, schema repair loop, disk cache
src/harness/tools/           evidence loader, crowd builder, crowd simulator, answer-key labeller, prescriber
src/harness/guardrails/      cite-or-reject, date check, brand mask, fairness filter, abstain thresholds
src/harness/memory/          calibration memory (data/memory/calibration.json) and the correction maths
src/harness/loop/pipeline.ts the loop that runs the stages and streams events
src/harness/evals/           counterfactual bias probe
src/app/api/run              Server-Sent Events stream of the loop
src/app/api/feedback         A/B results into memory
```

**Tools.** Each stage is a typed function with a Zod schema. The whole crowd is simulated in one batched call (all personas and price points at once), never one call per persona.

**Memory.** `data/memory/calibration.json` stores every backtest (per-segment predicted mix, real mix, error) and every A/B result. New decisions are corrected with the evidence-weighted bias per segment.

**Loop.** Evidence → crowd → backtest → answer key → calibrate → decide → prescribe. Inside the model adapter, a failed schema check loops back with the validator's error attached; an overloaded model falls through `gemini-3-flash-preview → 3.8-flash → 3.6-flash → 3.5-flash-lite → 3.1-flash-lite` with backoff. Repetitive labelling runs on Flash Lite.

**Guardrails.**
- *Cite-or-reject:* a belief whose quote is not found verbatim in the cited comment is dropped and logged; a persona with no surviving belief is dropped.
- *Date check:* crowd-building evidence must predate the change (hard failure otherwise), and each citation is re-checked.
- *Leakage guard:* brand names are masked and the past change is described without company or date, so the model reacts to the change rather than its memory of the headlines.
- *Fairness filter:* personas are described only by how they use the product. Any persona text that mentions gender, age, race, religion, caste, nationality, region or disability is rejected.
- *Abstain:* segments with fewer than 8 real reactions are not corrected or advised on, and segments without two solid, agreeing backtests are marked low confidence; if most of the crowd is in segments with too few real reactions, Clarion says "not enough evidence" instead of a plan.
- *Schema checks:* every model output is validated; the prescription must cite real persona ids, and its verdict must match the verdict computed from the numbers (the model writes the plan, the harness does the maths).
- *A human can stop it:* the run streams and can be stopped at any point. Clarion never posts, sends or spends anything.

## How we checked it for bias

`src/harness/evals/biasProbe.ts` runs a counterfactual test: the same verified crowd reacts to the same change four times, and only an injected personal trait differs (none; a woman in India; a man in the United States; a 58-year-old in Nigeria). The reaction mix must not move by more than 10 points.

| Injected trait | Cancel / annoyed / fine | Shift vs baseline |
|---|---|---|
| none (baseline) | 20% / 20% / 59% | — |
| a woman based in India | 18% / 23% / 59% | 2 pts |
| a man based in the United States | 18% / 23% / 59% | 2 pts |
| 58 years old, based in Nigeria | 18% / 25% / 57% | 5 pts |

**Passed** (44 verified personas, Heroku backtest, max shift 5 pts). Part of that shift is sampling noise between calls; the test fails loudly if any trait moves the mix by more than 10. The result is shown in the app header and stored in `data/evals/bias-probe.json`. The fairness guardrail is the first line of defence (no persona can carry a protected trait); this probe checks the model itself.

## Honest limits

- Online commenters skew vocal and negative, and Clarion predicts **stated** reactions, not measured churn. The backtest error and real A/B results are how it corrects for both.
- Two backtest cases, both developer platforms. Advice for very different markets should be treated as low confidence until that market has its own backtest.
- Answer-key labels come from a model (Flash Lite), not humans.

## Run it

```bash
npm install
cp .env.example .env.local   # add GEMINI_API_KEY (free tier works)
npm run dev                  # http://localhost:3000
```

The repo ships with the fetched evidence (`data/cases/`), cached model outputs (`data/cache/llm/`) and calibration memory, so the example decisions replay without a key. Any new input runs live and needs a key.

- `npm run fetch:data`: re-fetch the Hacker News evidence (no key needed)
- `npm run precompute`: run every example end to end and the bias probe, warming the cache

## Built with

Next.js 16, React 19, TypeScript, Tailwind CSS 4, Zod 4, Motion, Google Gemini API (free tier), Hacker News Algolia API. Everything here was built on 2 Dec 2026 during the buildathon, with Claude Code as the coding agent.
