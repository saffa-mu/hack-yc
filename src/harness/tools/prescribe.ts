// Tool: turn calibrated numbers into an action plan. The numbers are computed by the harness;
// the model only writes the plan and must cite personas that exist.
import { z } from "zod";
import { callModel } from "@/model/gemini";
import type { DecisionInput, Prescription } from "@/harness/types";

const PrescriptionSchema = z.object({
  verdict: z.enum(["ship", "ship-modified", "hold"]),
  headline: z.string(),
  rationale: z.string(),
  abTest: z.object({ cohort: z.string(), duration: z.string(), primaryMetric: z.string(), stopRule: z.string() }),
  announcement: z.object({ subject: z.string(), body: z.string() }),
  citedPersonaIds: z.array(z.string()),
});

const SYSTEM = `You are a careful pricing analyst. You are given numbers that were already computed and calibrated against a real past price change. Do not change or invent numbers; quote them as given.
Write a plan a founder can act on this week: a verdict, a one-line headline, a short rationale (max 70 words), an A/B test plan, and a customer announcement (max 110 words, honest, no dark patterns, offers the most at-risk segment a concrete path).
Cite 2-4 persona ids whose reasons support the plan.`;

export async function prescribe(input: DecisionInput, facts: string) {
  const prompt = `Decision being tested: ${input.product}: ${input.unit} price from ${input.currentPrice} to ${input.newPrice}. ${input.details}

Calibrated results:
${facts}`;
  const { data, trace } = await callModel({ label: "Write prescription", tier: "reason", system: SYSTEM, prompt, schema: PrescriptionSchema, temperature: 0.4 });
  return { prescription: data as Prescription, trace };
}

const BareSchema = z.object({ answer: z.string() });

/** The contrast: one prompt, no evidence, no backtest, no guardrails. */
export async function askBareModel(input: DecisionInput) {
  const prompt = `We run ${input.product}. We plan to change the ${input.unit} price from $${input.currentPrice} to $${input.newPrice}. ${input.details}
How will our customers react (what share will cancel) and what should we do? Answer in under 110 words.`;
  const { data, trace } = await callModel({ label: "Bare model (no harness)", tier: "reason", system: "You are a helpful assistant.", prompt, schema: BareSchema, temperature: 0.7 });
  return { text: data.answer, trace };
}
