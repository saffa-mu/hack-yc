// The loop. Collect evidence → build a verified crowd → backtest a real past change →
// build the answer key → measure and store the error → test the new decision with the
// correction applied → prescribe, or abstain. Every step streams an event to the UI.
import { MIN_CROWD, segmentConfidence } from "@/harness/guardrails/abstain";
import { verifyCrowd } from "@/harness/guardrails/citations";
import { assertBeforeCutoff, maskBrands } from "@/harness/guardrails/evidence";
import { aggregateBias, calibrateCase } from "@/harness/memory/calibration";
import { recordCase, summarize } from "@/harness/memory/store";
import { correct, mixOf, pct, weightedMean } from "@/harness/mix";
import { buildCrowd } from "@/harness/tools/crowd";
import { CASES, loadCase, selectEvidence, type CaseId } from "@/harness/tools/evidence";
import { labelAnswerKey } from "@/harness/tools/labeler";
import { askBareModel, prescribe } from "@/harness/tools/prescribe";
import { simulateCrowd } from "@/harness/tools/simulate";
import { SEGMENTS, type Confidence, type DecisionInput, type HarnessEvent, type Persona, type Segment, type StageId, type VariantResult } from "@/harness/types";

export interface RunInput {
  caseId: CaseId;
  decision: DecisionInput;
  crowdSize?: number;
}

const EVIDENCE_CAP = 140;
const MIN_STAGE_MS = 700; // keeps cached replays legible; real latency is shown in the trace

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function variantPrices(current: number, next: number): number[] {
  const round = (p: number) => (p >= 10 ? Math.round(p) : Math.round(p * 2) / 2);
  const prices = [1, 0.6, 0.3].map((f) => round(current + (next - current) * f));
  return [...new Set(prices)].filter((p) => p !== current);
}

function maskPersonas(personas: Persona[], brands: string[]) {
  let count = 0;
  const mask = (s: string) => {
    const r = maskBrands(s, brands);
    count += r.masked;
    return r.text;
  };
  const masked = personas.map((p) => ({
    ...p,
    profile: mask(p.profile),
    beliefs: p.beliefs.map((b) => ({ ...b, quote: mask(b.quote), claim: mask(b.claim) })),
  }));
  return { masked, count };
}

export async function* runHarness(input: RunInput): AsyncGenerator<HarnessEvent> {
  const started = Date.now();
  const meta = CASES.find((c) => c.id === input.caseId);
  if (!meta) throw new Error(`Unknown case ${input.caseId}`);
  const { decision } = input;

  let stageStart = 0;
  async function* stage(id: StageId, status: "running" | "done", summary?: string): AsyncGenerator<HarnessEvent> {
    if (status === "running") stageStart = Date.now();
    else await sleep(Math.max(0, MIN_STAGE_MS - (Date.now() - stageStart)));
    yield { type: "stage", stage: id, status, summary };
  }

  // The contrast answer runs alongside the harness.
  const bare = askBareModel(decision).catch((e: unknown) => ({ text: `Bare model unavailable: ${(e as Error).message}`, trace: null }));

  // 1 · Evidence (tool + temporal guardrail)
  yield* stage("evidence", "running");
  const file = await loadCase(input.caseId);
  const evidence = selectEvidence(file.before, EVIDENCE_CAP);
  assertBeforeCutoff(evidence, file.announcedAtUnix);
  yield { type: "guardrail", rule: "temporal", passed: true, detail: `All ${evidence.length} crowd-building comments are dated before ${file.announcedAt}` };
  // Show readers comments that talk about money, not job-board posts that happen to mention the product.
  const showable = evidence.filter((c) => /\b(free|pay|paid|price|pricing|cost|plan)\b/i.test(c.text) && !/^(SEEKING|.{0,90}\|.{0,90}\|)/.test(c.text));
  const step = Math.max(1, Math.ceil(showable.length / 8));
  yield {
    type: "evidence",
    caseId: file.id,
    product: file.product,
    cutoff: file.announcedAt,
    beforeCount: file.before.length,
    afterCount: file.after.length,
    usedCount: evidence.length,
    samples: showable.filter((_, i) => i % step === 0).map(({ id, text, createdAt, url }) => ({ id, text: text.slice(0, 220), createdAt, url })),
  };
  yield* stage("evidence", "done", `${evidence.length} comments before ${file.announcedAt}`);

  // 2 · Crowd (tool + cite-or-reject + fairness guardrails)
  yield* stage("crowd", "running");
  const requested = input.crowdSize ?? 48;
  const built = await buildCrowd(evidence, requested);
  yield { type: "trace", call: built.trace };
  const verified = verifyCrowd(built.candidates, new Map(evidence.map((c) => [c.id, c])), file.announcedAtUnix);
  for (const r of verified.rejections) yield { type: "guardrail", rule: r.rule, passed: false, detail: `${r.personaId}: ${r.detail}` };
  yield { type: "crowd", personas: verified.personas, rejections: verified.rejections, requested };
  if (verified.personas.length < MIN_CROWD) {
    yield { type: "guardrail", rule: "abstain", passed: false, detail: `Only ${verified.personas.length} personas survived verification; at least ${MIN_CROWD} are needed.` };
    yield { type: "error", message: "Not enough verified evidence to build a crowd. The harness stopped instead of guessing." };
    return;
  }
  yield* stage("crowd", "done", `${verified.personas.length} verified, ${verified.rejections.length} rejected`);

  const bareResult = await bare;
  if (bareResult.trace) yield { type: "trace", call: bareResult.trace };
  yield { type: "bare", text: bareResult.text };

  // 3 · Backtest (the crowd meets the hidden past change)
  yield* stage("backtest", "running");
  const { masked, count } = maskPersonas(verified.personas, [...meta.brands]);
  yield { type: "guardrail", rule: "brand-mask", passed: true, detail: `Masked ${count} brand mentions; the change is described without company name or dates` };
  const backtest = await simulateCrowd({
    label: "Backtest the past change",
    personas: masked,
    scenario: file.anonymizedChange,
    variants: [{ index: 0, description: "The change exactly as announced." }],
  });
  yield { type: "trace", call: backtest.trace };
  yield { type: "guardrail", rule: "schema", passed: backtest.missing === 0, detail: `${backtest.expected - backtest.missing}/${backtest.expected} persona reactions returned` };
  yield { type: "backtest", change: file.anonymizedChange, reactions: backtest.reactions };
  yield* stage("backtest", "done", `${backtest.reactions.length} reactions to the hidden change`);

  // 4 · Answer key (what real customers said after the change)
  yield* stage("answer-key", "running");
  const key = await labelAnswerKey(file.after);
  for (const t of key.traces) yield { type: "trace", call: t };
  yield {
    type: "answer-key",
    labelled: key.labelled,
    relevant: key.labels.length,
    actual: mixOf(key.labels.map((l) => l.reaction)),
    bySegment: SEGMENTS.map((segment) => {
      const ls = key.labels.filter((l) => l.segment === segment);
      return { segment, n: ls.length, mix: mixOf(ls.map((l) => l.reaction)) };
    }),
  };
  yield* stage("answer-key", "done", `${key.labels.length} real reactions in ${key.labelled} later comments`);

  // 5 · Calibrate (memory write)
  yield* stage("calibrate", "running");
  const calibration = calibrateCase({ caseId: file.id, product: file.product, personas: verified.personas, reactions: backtest.reactions, labels: key.labels });
  const memory = await recordCase(calibration);
  yield { type: "calibration", calibration, memory: summarize(memory) };
  yield* stage("calibrate", "done", `${Math.round(calibration.overall.tvd * 100)} pts off overall, saved to memory`);

  // 6 · Decide (the user's change, corrected by memory)
  yield* stage("decide", "running");
  const prices = variantPrices(decision.currentPrice, decision.newPrice);
  const sim = await simulateCrowd({
    label: "Simulate your decision",
    personas: masked,
    scenario: `${decision.product} changes its ${decision.unit} price from $${decision.currentPrice} to $${decision.newPrice}. ${decision.details}`.trim(),
    variants: prices.map((p, index) => ({ index, description: `The price becomes $${p} per ${decision.unit}.` })),
  });
  yield { type: "trace", call: sim.trace };
  yield { type: "guardrail", rule: "schema", passed: sim.missing === 0, detail: `${sim.expected - sim.missing}/${sim.expected} reactions returned across ${prices.length} price points` };

  const bias = aggregateBias(memory);
  const segmentOf = new Map(verified.personas.map((p) => [p.id, p.segment]));
  const segConf = Object.fromEntries(SEGMENTS.map((s) => [s, segmentConfidence(bias[s])])) as Record<
    Segment,
    { confidence: Confidence; reason?: string }
  >;

  const variants: VariantResult[] = prices.map((price, index) => {
    const rs = sim.reactions.filter((r) => r.variant === index);
    const bySegment = SEGMENTS.map((segment) => {
      const seg = rs.filter((r) => segmentOf.get(r.personaId) === segment);
      const raw = mixOf(seg.map((r) => r.reaction));
      const confidence = segConf[segment].confidence;
      return { segment, raw, corrected: confidence === "abstain" ? raw : correct(raw, bias[segment].bias), n: seg.length, confidence };
    });
    const raw = mixOf(rs.map((r) => r.reaction));
    const corrected = weightedMean(bySegment.map((s) => ({ mix: s.corrected, weight: s.n })));
    return { price, raw, corrected, bySegment, revenueIndex: price * (1 - corrected.cancel) };
  });

  const shareIn = (c: Confidence) =>
    SEGMENTS.filter((s) => segConf[s].confidence === c).reduce((n, s) => n + verified.personas.filter((p) => p.segment === s).length, 0) / verified.personas.length;
  const confidence: Confidence = shareIn("abstain") > 0.5 ? "abstain" : shareIn("calibrated") >= 0.5 ? "calibrated" : "low";
  const best = variants.reduce((b, v, i) => (v.revenueIndex > variants[b].revenueIndex ? i : b), 0);
  const holds = decision.currentPrice > 0 && variants[best].revenueIndex <= decision.currentPrice;
  const abstainReason =
    confidence === "abstain"
      ? `Most of the crowd sits in segments without enough calibration evidence (${SEGMENTS.filter((s) => segConf[s].confidence === "abstain")
          .map((s) => `${s}: ${segConf[s].reason}`)
          .join("; ")}).`
      : undefined;
  const recommended = abstainReason || holds ? null : best;
  if (abstainReason) yield { type: "guardrail", rule: "abstain", passed: false, detail: abstainReason };
  yield { type: "decision", input: decision, variants, recommended, reactions: sim.reactions, confidence, abstainReason };
  yield* stage("decide", "done", abstainReason ? "Abstained: evidence too thin" : recommended === null ? "Keep the current price" : `Best tested price $${variants[recommended].price}`);

  // 7 · Prescribe (only when the evidence supports it)
  yield* stage("prescribe", "running");
  if (abstainReason) {
    yield { type: "prescription", prescription: null, abstainReason };
  } else {
    const pick = recommended ?? best;
    const verdict = recommended === null ? "hold" : pick === 0 ? "ship" : "ship-modified";
    const v = variants[pick];
    const risky = [...v.bySegment].sort((a, b) => b.corrected.cancel - a.corrected.cancel)[0];
    const reasons = sim.reactions
      .filter((r) => r.variant === pick && r.reaction !== "fine")
      .slice(0, 8)
      .map((r) => `${r.personaId} (${segmentOf.get(r.personaId)}, ${r.reaction}): ${r.reason}`);
    const facts = [
      `Computed verdict: ${verdict}${recommended === null ? " (no tested price beats current revenue)" : ` at $${v.price}`}.`,
      ...variants.map(
        (x) => `$${x.price}: cancel ${pct(x.corrected.cancel)}, annoyed ${pct(x.corrected.annoyed)}, fine ${pct(x.corrected.fine)} (uncorrected cancel ${pct(x.raw.cancel)}), revenue index ${x.revenueIndex.toFixed(2)}`,
      ),
      `Segment most at risk: ${risky.segment} (cancel ${pct(risky.corrected.cancel)}, confidence ${risky.confidence}).`,
      `Overall confidence: ${confidence}. Backtest error: ${pct(calibration.overall.tvd)}.`,
      `Persona reasons:\n${reasons.join("\n")}`,
    ].join("\n");
    const { prescription, trace } = await prescribe(decision, facts);
    yield { type: "trace", call: trace };
    const validIds = prescription.citedPersonaIds.filter((id) => segmentOf.has(id));
    yield {
      type: "guardrail",
      rule: "schema",
      passed: validIds.length === prescription.citedPersonaIds.length && prescription.verdict === verdict,
      detail: `Plan cites ${validIds.length}/${prescription.citedPersonaIds.length} real personas; verdict ${prescription.verdict === verdict ? "matches" : "corrected to"} the computed "${verdict}"`,
    };
    yield { type: "prescription", prescription: { ...prescription, verdict, citedPersonaIds: validIds } };
  }
  yield* stage("prescribe", "done");
  yield { type: "done", ms: Date.now() - started };
}
