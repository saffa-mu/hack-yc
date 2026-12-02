// Tool: build the answer key. Comments written AFTER the change are labelled into the
// same three reactions, in batches on the cheaper Flash Lite tier. Cached after the first run.
import { z } from "zod";
import { callModel } from "@/model/gemini";
import type { CallTrace, EvidenceComment, Reaction, Segment } from "@/harness/types";

const LabelSchema = z.object({
  labels: z.array(
    z.object({
      id: z.string(),
      relevant: z.boolean(),
      reaction: z.enum(["cancel", "annoyed", "fine", "none"]),
      segment: z.enum(["hobbyist", "startup", "enterprise", "unknown"]),
    }),
  ),
});

const SYSTEM = `You label public comments written after a developer platform announced a pricing change.
For each comment decide:
- relevant: true only if the writer states their own (or their team's) reaction or intent about the change.
- reaction: cancel (leaving, migrating, already moved), annoyed (complains but stays, pays or is undecided), fine (accepts or supports it), none (not relevant).
- segment, from what the writer says about themselves: hobbyist (side projects, learning, personal), startup (small company, freelancer, client work), enterprise (large organisation), unknown.
Judge only from the text. Do not guess segment from names, language or any personal trait.`;

export interface AnswerLabel {
  id: string;
  reaction: Reaction;
  segment: Segment | "unknown";
}

export async function labelAnswerKey(comments: EvidenceComment[], batchSize = 60) {
  const labels: AnswerLabel[] = [];
  const traces: CallTrace[] = [];
  let labelled = 0;
  for (let i = 0; i < comments.length; i += batchSize) {
    const batch = comments.slice(i, i + batchSize);
    const prompt = `Label these ${batch.length} comments. Return one label per id.\n\n${batch
      .map((c) => `[${c.id}] ${c.text.slice(0, 600).replace(/\s+/g, " ")}`)
      .join("\n")}`;
    const { data, trace } = await callModel({
      label: `Label answer key ${i / batchSize + 1}/${Math.ceil(comments.length / batchSize)}`,
      tier: "bulk",
      system: SYSTEM,
      prompt,
      schema: LabelSchema,
      temperature: 0,
    });
    traces.push(trace);
    const ids = new Set(batch.map((c) => c.id));
    for (const l of data.labels) {
      if (!ids.has(l.id)) continue;
      labelled++;
      if (l.relevant && l.reaction !== "none") labels.push({ id: l.id, reaction: l.reaction, segment: l.segment });
    }
  }
  return { labels, labelled, traces };
}
