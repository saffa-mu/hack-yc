// Tool: run the crowd. The whole panel answers every price variant in ONE batched call.
import { z } from "zod";
import { callModel } from "@/model/gemini";
import { REACTIONS, type Persona, type PersonaReaction } from "@/harness/types";

const ReactionsSchema = z.object({
  reactions: z.array(
    z.object({
      personaId: z.string(),
      variant: z.number().int(),
      reaction: z.enum(REACTIONS),
      reason: z.string(),
    }),
  ),
});

const SYSTEM = `You role-play a panel of real customers of a developer platform. Each persona reacts only from their own profile and the beliefs quoted from their own words.
Reactions:
- cancel: will leave, migrate away or stop using it
- annoyed: complains but stays or pays
- fine: accepts the change without real objection
Give a one-sentence reason in the persona's own voice that points to one of their beliefs.
Do not use any knowledge you may have of how real companies' price changes played out.`;

export interface Variant {
  index: number;
  description: string;
}

export function describePersona(p: Persona, note = ""): string {
  const beliefs = p.beliefs.map((b) => `"${b.quote}" (${b.claim})`).join("; ");
  return `${p.id} | ${p.segment} | price sensitivity ${p.priceSensitivity} | ${p.profile}${note ? ` ${note}` : ""} | beliefs: ${beliefs}`;
}

export async function simulateCrowd(opts: { label: string; personas: Persona[]; scenario: string; variants: Variant[]; notes?: Map<string, string> }) {
  const { label, personas, scenario, variants, notes } = opts;
  const panel = personas.map((p) => describePersona(p, notes?.get(p.id))).join("\n");
  const options = variants.map((v) => `variant ${v.index}: ${v.description}`).join("\n");
  const prompt = `Situation: ${scenario}

Options to react to:
${options}

Panel (${personas.length} personas):
${panel}

Return one reaction per persona per variant (${personas.length * variants.length} reactions in total).`;

  const { data, trace } = await callModel({ label, tier: "reason", system: SYSTEM, prompt, schema: ReactionsSchema, temperature: 0.3 });

  // Coverage check: keep one reaction per known persona × variant, report what is missing.
  const known = new Set(personas.map((p) => p.id));
  const seen = new Map<string, PersonaReaction>();
  for (const r of data.reactions) {
    const key = `${r.personaId}:${r.variant}`;
    if (known.has(r.personaId) && variants.some((v) => v.index === r.variant) && !seen.has(key)) seen.set(key, r);
  }
  const expected = personas.length * variants.length;
  return { reactions: [...seen.values()], missing: expected - seen.size, expected, trace };
}
