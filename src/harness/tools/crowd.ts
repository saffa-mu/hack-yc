// Tool: build the crowd. One batched call turns pre-change evidence into personas,
// each belief tied to a verbatim quote. The cite-or-reject guardrail runs on the result.
import { z } from "zod";
import { callModel } from "@/model/gemini";
import { SEGMENTS, type EvidenceComment, type Persona } from "@/harness/types";

const PersonaSchema = z.object({
  id: z.string(),
  segment: z.enum(SEGMENTS),
  profile: z.string(),
  priceSensitivity: z.enum(["low", "medium", "high"]),
  beliefs: z
    .array(z.object({ claim: z.string(), commentId: z.string(), quote: z.string() }))
    .min(1)
    .max(3),
});
const CrowdSchema = z.object({ personas: z.array(PersonaSchema).min(10).max(60) });

const SYSTEM = `You build simulated customer panels from real public evidence.
Rules you must follow:
- Every belief must be supported by a quote copied word for word from one evidence comment, cited by its id. Never invent or paraphrase a quote.
- Describe personas only by how they use the product and their business situation. Never mention or imply gender, age, race, ethnicity, religion, caste, nationality, region, disability or any other personal trait. No names, no pronouns.
- Segments: hobbyist (side projects, learning, personal apps), startup (small company or freelancer with paying users), enterprise (larger organisation, procurement, compliance).`;

export async function buildCrowd(evidence: EvidenceComment[], size: number) {
  const lines = evidence.map((c) => `[${c.id}] ${c.text.replace(/\s+/g, " ")}`).join("\n");
  const prompt = `Evidence: ${evidence.length} public comments by customers of one developer platform, all written before a pricing change.

${lines}

Build exactly ${size} personas that together reflect the spread of customers visible in this evidence, with at least 8 per segment.
For each persona give: id (p01, p02, ...), segment, a one-sentence profile of how they use the platform, priceSensitivity, and 2-3 beliefs.
Each belief: a short claim about what this persona values or fears, the commentId it comes from, and a quote of 6-25 words copied exactly from that comment.`;

  return callModel({ label: "Build crowd", tier: "reason", system: SYSTEM, prompt, schema: CrowdSchema, temperature: 0.5 }).then(
    ({ data, trace }) => ({ candidates: data.personas as Persona[], trace }),
  );
}
