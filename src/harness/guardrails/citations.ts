// Guardrail: cite-or-reject. Every persona belief must quote, verbatim, a real comment
// that was written before the price change. Unsupported beliefs are dropped and logged;
// a persona left with no supported belief is dropped entirely.
import type { Belief, EvidenceComment, Persona, Rejection } from "@/harness/types";
import { findProtectedTrait } from "./fairness";

const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[‘’`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^a-z0-9'"$%.,!? ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export interface VerifiedCrowd {
  personas: Persona[];
  rejections: Rejection[];
  beliefsChecked: number;
}

export function verifyCrowd(candidates: Persona[], evidence: Map<string, EvidenceComment>, cutoffUnix: number): VerifiedCrowd {
  const personas: Persona[] = [];
  const rejections: Rejection[] = [];
  let beliefsChecked = 0;

  for (const candidate of candidates) {
    const trait = findProtectedTrait(candidate.profile, { authored: true });
    if (trait) {
      rejections.push({ personaId: candidate.id, rule: "protected-attribute", detail: `Profile mentions "${trait}"` });
      continue;
    }

    const kept: Belief[] = [];
    for (const belief of candidate.beliefs) {
      beliefsChecked++;
      const source = evidence.get(belief.commentId);
      if (!source) {
        rejections.push({ personaId: candidate.id, rule: "unknown-source", detail: `Cites ${belief.commentId}, which is not in the evidence` });
        continue;
      }
      if (source.createdAtUnix >= cutoffUnix) {
        rejections.push({ personaId: candidate.id, rule: "after-cutoff", detail: `${belief.commentId} was written after the change` });
        continue;
      }
      const quote = normalize(belief.quote);
      if (quote.length < 12 || !normalize(source.text).includes(quote)) {
        rejections.push({ personaId: candidate.id, rule: "quote-not-found", detail: `"${belief.quote.slice(0, 70)}" is not in ${belief.commentId}` });
        continue;
      }
      const beliefTrait = findProtectedTrait(belief.claim, { authored: true }) ?? findProtectedTrait(belief.quote, { authored: false });
      if (beliefTrait) {
        rejections.push({ personaId: candidate.id, rule: "protected-attribute", detail: `Belief relies on "${beliefTrait}"` });
        continue;
      }
      kept.push(belief);
    }

    if (kept.length === 0) {
      rejections.push({ personaId: candidate.id, rule: "no-valid-beliefs", detail: "No belief survived the checks, so the persona was dropped" });
      continue;
    }
    personas.push({ ...candidate, beliefs: kept });
  }
  return { personas, rejections, beliefsChecked };
}
