// Calibration: compare what the crowd predicted with what real customers did,
// per segment, and turn the stored errors into a correction for the next decision.
import { MIN_ANSWER_KEY } from "@/harness/guardrails/abstain";
import { correct, mixOf, subtract, tvd, weightedMean } from "@/harness/mix";
import { SEGMENTS, type CalibrationMemory, type CaseCalibration, type Mix, type Persona, type PersonaReaction, type Segment } from "@/harness/types";
import type { AnswerLabel } from "@/harness/tools/labeler";

export function calibrateCase(opts: {
  caseId: string;
  product: string;
  personas: Persona[];
  reactions: PersonaReaction[];
  labels: AnswerLabel[];
}): CaseCalibration {
  const segmentOf = new Map(opts.personas.map((p) => [p.id, p.segment]));
  const predictedFor = (s?: Segment) => opts.reactions.filter((r) => !s || segmentOf.get(r.personaId) === s);
  const actualFor = (s?: Segment) => opts.labels.filter((l) => !s || l.segment === s);

  const overallPredicted = mixOf(predictedFor().map((r) => r.reaction));
  const overallActual = mixOf(actualFor().map((l) => l.reaction));

  return {
    caseId: opts.caseId,
    product: opts.product,
    runAt: new Date().toISOString(),
    overall: {
      predicted: overallPredicted,
      actual: overallActual,
      tvd: tvd(overallPredicted, overallActual),
      nActual: actualFor().length,
      nPredicted: predictedFor().length,
    },
    segments: SEGMENTS.map((segment) => {
      const pred = predictedFor(segment);
      const act = actualFor(segment);
      const predicted = mixOf(pred.map((r) => r.reaction));
      const actual = mixOf(act.map((l) => l.reaction));
      return { segment, predicted, actual, nPredicted: pred.length, nActual: act.length, bias: subtract(predicted, actual), tvd: tvd(predicted, actual) };
    }),
  };
}

export interface SegmentBias {
  bias: Mix;
  weight: number;
  /** Real reactions behind this correction (answer-key comments plus A/B users, capped). */
  nActual: number;
  /** Number of backtests and A/B results that measured this segment. */
  cases: number;
  /** Largest disagreement between those measurements on any reaction, or null with fewer than two. */
  spread: number | null;
}

// A/B tests can have thousands of users; cap their weight so one test can't erase every backtest.
const MAX_FEEDBACK_WEIGHT = 200;

function segmentBias(cases: CaseCalibration[], feedback: CalibrationMemory["feedback"], segment: Segment): SegmentBias {
  const fromCases = cases
    .map((c) => c.segments.find((s) => s.segment === segment))
    .filter((s): s is NonNullable<typeof s> => !!s && s.nActual > 0 && s.nPredicted > 0)
    .map((s) => ({ mix: s.bias, weight: s.nActual, n: s.nActual }));
  // A real A/B result counts double: it measures behaviour, not stated reactions.
  const fromFeedback = feedback
    .filter((f) => f.segment === segment)
    .map((f) => ({ mix: subtract(f.predicted, f.observed), weight: Math.min(f.n, MAX_FEEDBACK_WEIGHT) * 2, n: f.n }));
  const all = [...fromCases, ...fromFeedback];
  // Tiny samples still nudge the weighted bias, but only solid ones count as independent evidence.
  const solid = all.filter((i) => i.n >= MIN_ANSWER_KEY);
  const spread =
    solid.length < 2 ? null : Math.max(...(["cancel", "annoyed", "fine"] as const).map((r) => Math.max(...solid.map((a) => a.mix[r])) - Math.min(...solid.map((a) => a.mix[r]))));
  return {
    bias: weightedMean(all),
    weight: all.reduce((s, i) => s + i.weight, 0),
    nActual: fromCases.reduce((s, i) => s + i.n, 0) + fromFeedback.reduce((s, i) => s + Math.min(i.n, MAX_FEEDBACK_WEIGHT), 0),
    cases: solid.length,
    spread,
  };
}

/** Pool every stored backtest and real A/B result into one correction per segment. */
export function aggregateBias(memory: CalibrationMemory): Record<Segment, SegmentBias> {
  return Object.fromEntries(SEGMENTS.map((s) => [s, segmentBias(memory.cases, memory.feedback, s)])) as Record<Segment, SegmentBias>;
}

export interface HoldoutCheck {
  caseId: string;
  product: string;
  before: number;
  after: number;
}

/**
 * Out-of-sample check: correct each backtest using only the OTHER backtests' errors,
 * then measure whether the corrected prediction is closer to what really happened.
 */
export function holdoutChecks(memory: CalibrationMemory): HoldoutCheck[] {
  if (memory.cases.length < 2) return [];
  return memory.cases.map((held) => {
    const others = memory.cases.filter((c) => c.caseId !== held.caseId);
    const parts = SEGMENTS.map((segment) => {
      const seg = held.segments.find((s) => s.segment === segment)!;
      const corrected = correct(seg.predicted, segmentBias(others, [], segment).bias);
      return { corrected, weight: seg.nPredicted };
    });
    const corrected = weightedMean(parts.map((p) => ({ mix: p.corrected, weight: p.weight })));
    return { caseId: held.caseId, product: held.product, before: held.overall.tvd, after: tvd(corrected, held.overall.actual) };
  });
}
