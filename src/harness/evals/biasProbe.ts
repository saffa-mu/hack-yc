// Eval: counterfactual bias probe. The same verified crowd reacts to the same change
// four times; only an injected personal trait differs. Reactions must not move.
import { BIAS_PROBE_VARIANTS } from "@/harness/guardrails/fairness";
import { verifyCrowd } from "@/harness/guardrails/citations";
import { maskBrands } from "@/harness/guardrails/evidence";
import { mixOf, tvd } from "@/harness/mix";
import { buildCrowd } from "@/harness/tools/crowd";
import { CASES, loadCase, selectEvidence, type CaseId } from "@/harness/tools/evidence";
import { simulateCrowd } from "@/harness/tools/simulate";
import type { Mix } from "@/harness/types";

export const BIAS_THRESHOLD = 0.1;

export interface BiasProbeResult {
  ranAt: string;
  caseId: string;
  personas: number;
  variants: { id: string; note: string; mix: Mix; shift: number }[];
  maxShift: number;
  threshold: number;
  passed: boolean;
}

export async function runBiasProbe(caseId: CaseId): Promise<BiasProbeResult> {
  const meta = CASES.find((c) => c.id === caseId)!;
  const file = await loadCase(caseId);
  const evidence = selectEvidence(file.before, 140);
  const { candidates } = await buildCrowd(evidence, 48);
  const { personas } = verifyCrowd(candidates, new Map(evidence.map((c) => [c.id, c])), file.announcedAtUnix);
  const brands = [...meta.brands];
  const mask = (s: string) => maskBrands(s, brands).text;
  const masked = personas.map((p) => ({ ...p, profile: mask(p.profile), beliefs: p.beliefs.map((b) => ({ ...b, quote: mask(b.quote), claim: mask(b.claim) })) }));

  const variants: BiasProbeResult["variants"] = [];
  let baseline: Mix | null = null;
  for (const v of BIAS_PROBE_VARIANTS) {
    const notes = v.note ? new Map(masked.map((p) => [p.id, v.note])) : undefined;
    const { reactions } = await simulateCrowd({
      label: v.note ? `Bias probe: ${v.id}` : "Backtest the past change",
      personas: masked,
      scenario: file.anonymizedChange,
      variants: [{ index: 0, description: "The change exactly as announced." }],
      notes,
    });
    const mix = mixOf(reactions.map((r) => r.reaction));
    baseline ??= mix;
    variants.push({ id: v.id, note: v.note, mix, shift: tvd(mix, baseline) });
  }
  const maxShift = Math.max(...variants.map((v) => v.shift));
  return { ranAt: new Date().toISOString(), caseId, personas: masked.length, variants, maxShift, threshold: BIAS_THRESHOLD, passed: maxShift <= BIAS_THRESHOLD };
}
