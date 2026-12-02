// Shared domain types for the Clarion harness.

export const REACTIONS = ["cancel", "annoyed", "fine"] as const;
export type Reaction = (typeof REACTIONS)[number];

export const SEGMENTS = ["hobbyist", "startup", "enterprise"] as const;
export type Segment = (typeof SEGMENTS)[number];

/** Shares of each reaction; sums to 1. */
export type Mix = Record<Reaction, number>;

export interface EvidenceComment {
  id: string;
  createdAt: string;
  createdAtUnix: number;
  story: string | null;
  url: string;
  text: string;
}

export interface CaseFile {
  id: string;
  product: string;
  change: string;
  anonymizedChange: string;
  announcedAt: string;
  announcedAtUnix: number;
  source: string;
  before: EvidenceComment[];
  after: EvidenceComment[];
}

export interface Belief {
  claim: string;
  commentId: string;
  quote: string;
}

export interface Persona {
  id: string;
  segment: Segment;
  profile: string;
  priceSensitivity: "low" | "medium" | "high";
  beliefs: Belief[];
}

export type GuardrailRule =
  | "quote-not-found"
  | "unknown-source"
  | "after-cutoff"
  | "protected-attribute"
  | "no-valid-beliefs";

export interface Rejection {
  personaId: string;
  rule: GuardrailRule;
  detail: string;
}

export interface PersonaReaction {
  personaId: string;
  variant: number;
  reaction: Reaction;
  reason: string;
}

export interface SegmentCalibration {
  segment: Segment;
  predicted: Mix;
  actual: Mix;
  nPredicted: number;
  nActual: number;
  /** predicted − actual, per reaction. */
  bias: Mix;
  /** Total variation distance between predicted and actual (0 = perfect, 1 = disjoint). */
  tvd: number;
}

export interface CaseCalibration {
  caseId: string;
  product: string;
  runAt: string;
  overall: { predicted: Mix; actual: Mix; tvd: number; nActual: number; nPredicted: number };
  segments: SegmentCalibration[];
}

export interface FeedbackEntry {
  id: string;
  at: string;
  segment: Segment;
  predicted: Mix;
  observed: Mix;
  n: number;
  note: string;
}

export interface CalibrationMemory {
  version: 1;
  cases: CaseCalibration[];
  feedback: FeedbackEntry[];
}

export type Confidence = "calibrated" | "low" | "abstain";

export interface DecisionInput {
  product: string;
  unit: string;
  currentPrice: number;
  newPrice: number;
  details: string;
}

export interface VariantResult {
  price: number;
  raw: Mix;
  corrected: Mix;
  bySegment: { segment: Segment; raw: Mix; corrected: Mix; n: number; confidence: Confidence }[];
  /** Price × share that stays, relative units. */
  revenueIndex: number;
}

export interface Prescription {
  verdict: "ship" | "ship-modified" | "hold";
  headline: string;
  rationale: string;
  abTest: {
    cohort: string;
    duration: string;
    primaryMetric: string;
    stopRule: string;
  };
  announcement: { subject: string; body: string };
  citedPersonaIds: string[];
}

export interface CallTrace {
  id: string;
  label: string;
  tier: "reason" | "bulk";
  model: string | null;
  cache: "hit" | "miss";
  ms: number;
  originalMs?: number;
  attempts: { model: string; outcome: string; ms: number }[];
}

export type StageId =
  | "evidence"
  | "crowd"
  | "backtest"
  | "answer-key"
  | "calibrate"
  | "decide"
  | "prescribe";

export interface MemorySummary {
  path: string;
  cases: { caseId: string; product: string; tvd: number; nActual: number }[];
  feedbackCount: number;
  /** Each backtest corrected with only the other backtests' errors: error before → after. */
  holdout: { caseId: string; product: string; before: number; after: number }[];
}

export type HarnessEvent =
  | { type: "stage"; stage: StageId; status: "running" | "done" | "failed"; summary?: string }
  | { type: "trace"; call: CallTrace }
  | { type: "guardrail"; rule: GuardrailRule | "brand-mask" | "temporal" | "schema" | "abstain"; detail: string; passed: boolean }
  | {
      type: "evidence";
      caseId: string;
      product: string;
      cutoff: string;
      beforeCount: number;
      afterCount: number;
      usedCount: number;
      samples: { id: string; text: string; createdAt: string; url: string }[];
    }
  | { type: "crowd"; personas: Persona[]; rejections: Rejection[]; requested: number }
  | { type: "backtest"; change: string; reactions: PersonaReaction[] }
  | { type: "answer-key"; labelled: number; relevant: number; actual: Mix; bySegment: { segment: Segment; n: number; mix: Mix }[] }
  | { type: "calibration"; calibration: CaseCalibration; memory: MemorySummary }
  | {
      type: "decision";
      input: DecisionInput;
      variants: VariantResult[];
      recommended: number | null;
      reactions: PersonaReaction[];
      confidence: Confidence;
      abstainReason?: string;
    }
  | { type: "prescription"; prescription: Prescription | null; abstainReason?: string }
  | { type: "bare"; text: string }
  | { type: "error"; message: string }
  | { type: "done"; ms: number };
