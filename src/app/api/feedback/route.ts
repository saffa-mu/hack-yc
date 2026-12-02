// The feedback loop: a real A/B result goes into calibration memory and corrects the next run.
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { readMemory, recordFeedback, summarize } from "@/harness/memory/store";
import { SEGMENTS } from "@/harness/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MixSchema = z.object({ cancel: z.number().min(0).max(1), annoyed: z.number().min(0).max(1), fine: z.number().min(0).max(1) });

const Body = z.object({
  segment: z.enum(SEGMENTS),
  predicted: MixSchema,
  observed: MixSchema.refine((m) => Math.abs(m.cancel + m.annoyed + m.fine - 1) < 0.02, { message: "Observed shares must add up to 100%." }),
  n: z.number().int().min(5).max(1_000_000),
  note: z.string().trim().max(200).default(""),
});

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: z.prettifyError(parsed.error) }, { status: 400 });
  try {
    const memory = await recordFeedback({ id: randomUUID(), at: new Date().toISOString(), ...parsed.data });
    return Response.json({ memory: summarize(memory) });
  } catch (err) {
    console.error("[feedback]", err);
    return Response.json({ error: "The result could not be saved to memory. Try again." }, { status: 500 });
  }
}

export async function GET() {
  try {
    return Response.json({ memory: summarize(await readMemory()) });
  } catch (err) {
    console.error("[feedback]", err);
    return Response.json({ error: "Memory could not be read." }, { status: 500 });
  }
}
