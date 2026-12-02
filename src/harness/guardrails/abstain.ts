// Guardrail: abstain instead of guessing when the evidence behind a correction is thin.
// A large raw error is fine if it is consistent (that is what calibration corrects);
// too few real reactions, or backtests that disagree, is not.
import type { Confidence } from "@/harness/types";

export const MIN_ANSWER_KEY = 8; // real post-change reactions needed in a segment
export const MIN_SOLID_ANSWER_KEY = 30;
export const MIN_CROWD = 20; // verified personas needed to simulate at all
export const MAX_SPREAD = 0.25; // how far backtests may disagree on a segment's bias

export function segmentConfidence(e: { nActual: number; cases: number; spread: number | null }): { confidence: Confidence; reason?: string } {
  if (e.nActual < MIN_ANSWER_KEY) return { confidence: "abstain", reason: `only ${Math.round(e.nActual)} real reactions to learn from` };
  if (e.cases < 2) return { confidence: "low", reason: "only one solid measurement so far" };
  if (e.spread !== null && e.spread > MAX_SPREAD) return { confidence: "low", reason: `backtests disagree by ${Math.round(e.spread * 100)} pts` };
  if (e.nActual < MIN_SOLID_ANSWER_KEY) return { confidence: "low", reason: `${Math.round(e.nActual)} real reactions` };
  return { confidence: "calibrated" };
}
