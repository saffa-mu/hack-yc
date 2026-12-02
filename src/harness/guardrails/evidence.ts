// Guardrails on what the crowd is allowed to know.
import type { EvidenceComment } from "@/harness/types";

/** Hard date check: the crowd may only learn from comments written before the change. */
export function assertBeforeCutoff(comments: EvidenceComment[], cutoffUnix: number): void {
  const late = comments.filter((c) => c.createdAtUnix >= cutoffUnix);
  if (late.length > 0) {
    throw new Error(`Temporal guardrail: ${late.length} crowd-building comments were written after the change (first: ${late[0].id}).`);
  }
}

/**
 * Leakage guard: the model may remember how a famous price change played out.
 * Brand names are masked so the crowd reacts to the change, not to its memory of the headlines.
 */
export function maskBrands(text: string, brands: string[]): { text: string; masked: number } {
  let masked = 0;
  let out = text;
  for (const brand of brands) {
    out = out.replace(new RegExp(`\\b${brand}\\b`, "gi"), () => {
      masked++;
      return "[the platform]";
    });
  }
  return { text: out, masked };
}
