// Streams every harness event to the browser as Server-Sent Events.
import { z } from "zod";
import { runHarness } from "@/harness/loop/pipeline";
import { NoModelKeyError } from "@/model/gemini";
import type { HarnessEvent } from "@/harness/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const Body = z.object({
  caseId: z.enum(["heroku-free-tier", "docker-free-team"]),
  decision: z
    .object({
      product: z.string().trim().min(2).max(80),
      unit: z.string().trim().min(1).max(30),
      currentPrice: z.number().min(0).max(100_000),
      newPrice: z.number().min(0).max(100_000),
      details: z.string().trim().max(300),
    })
    .refine((d) => d.newPrice !== d.currentPrice, { message: "The new price must differ from the current price." }),
});

/** What the person sees when a run fails: what happened and what to do, never a stack trace. */
function explain(err: unknown): string {
  if (err instanceof NoModelKeyError) {
    return "This input isn't in the recorded runs and no model key is configured, so it can't run live. Pick one of the example decisions, which replay from the cache.";
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (/chain failed/.test(msg)) {
    return "Every model in the fallback chain is busy or out of quota right now. Try again in a minute, or pick an example decision, which replays from the cache.";
  }
  if (/ENOENT|no such file/i.test(msg)) return "A backtest data file is missing on the server. Pick the other backtest case.";
  return `The run stopped: ${msg.slice(0, 240)}`;
}

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: z.prettifyError(parsed.error) }, { status: 400 });
  }

  const encoder = new TextEncoder();
  let cancelled = false;
  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: HarnessEvent) => {
        if (cancelled) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`));
        } catch {
          cancelled = true; // The browser went away; stop quietly.
        }
      };
      try {
        for await (const event of runHarness(parsed.data)) {
          if (cancelled) break;
          send(event);
        }
      } catch (err) {
        console.error("[run]", err);
        send({ type: "error", message: explain(err) });
      } finally {
        if (!cancelled) {
          try {
            controller.close();
          } catch {
            /* already closed */
          }
        }
      }
    },
    cancel() {
      cancelled = true;
    },
  });

  return new Response(stream, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive" },
  });
}
