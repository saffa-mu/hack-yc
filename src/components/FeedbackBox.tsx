"use client";
// Closing the loop: the real result of an A/B test goes into memory and corrects the next run.
import { useState } from "react";
import { pct } from "@/harness/mix";
import { SEGMENTS, type MemorySummary, type Mix, type Segment } from "@/harness/types";

export function FeedbackBox({ predicted, onSaved }: { predicted: Record<Segment, Mix>; onSaved: (m: MemorySummary) => void }) {
  const [segment, setSegment] = useState<Segment>("startup");
  const [cancelPct, setCancelPct] = useState(8);
  const [annoyedPct, setAnnoyedPct] = useState(20);
  const [n, setN] = useState(400);
  const [status, setStatus] = useState<{ kind: "idle" | "saving" | "saved" | "error"; text?: string }>({ kind: "idle" });

  const finePct = 100 - cancelPct - annoyedPct;
  const validN = Number.isFinite(n) && n >= 5;
  const valid = finePct >= 0 && cancelPct >= 0 && annoyedPct >= 0 && validN;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setStatus({ kind: "saving" });
    let res: Response;
    try {
      res = await fetch("/api/feedback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        segment,
        predicted: predicted[segment],
        observed: { cancel: cancelPct / 100, annoyed: annoyedPct / 100, fine: finePct / 100 },
        n,
        note: "A/B test result entered in Clarion",
      }),
      });
    } catch {
      return setStatus({ kind: "error", text: "Couldn't reach the server. Check your connection and save again." });
    }
    const json = (await res.json().catch(() => ({}))) as { memory?: MemorySummary; error?: string };
    if (!res.ok || !json.memory) return setStatus({ kind: "error", text: json.error ?? "Could not save the result." });
    onSaved(json.memory);
    setStatus({ kind: "saved", text: `Saved. The ${segment} correction now weighs this result twice as heavily as stated reactions.` });
  }

  const field = "w-full rounded border border-rule bg-sheet px-2 py-1.5 text-sm";
  return (
    <form onSubmit={submit} className="grid gap-3">
      <p className="text-sm text-muted">
        Clarion predicted {pct(predicted[segment].cancel)} of {segment}s would cancel. What did your test actually show?
      </p>
      <div className="grid grid-cols-4 gap-3">
        <label className="grid gap-1 text-xs text-muted">
          Segment
          <select className={field} value={segment} onChange={(e) => setSegment(e.target.value as Segment)}>
            {SEGMENTS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-muted">
          Cancelled %
          <input className={field} type="number" min={0} max={100} value={cancelPct} onChange={(e) => setCancelPct(Number(e.target.value))} />
        </label>
        <label className="grid gap-1 text-xs text-muted">
          Complained %
          <input className={field} type="number" min={0} max={100} value={annoyedPct} onChange={(e) => setAnnoyedPct(Number(e.target.value))} />
        </label>
        <label className="grid gap-1 text-xs text-muted">
          Users in test
          <input className={field} type="number" min={5} value={n} onChange={(e) => setN(Number(e.target.value))} />
        </label>
      </div>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={!valid || status.kind === "saving"} className="rounded bg-ink px-3 py-1.5 text-sm font-semibold text-sheet disabled:opacity-40">
          {status.kind === "saving" ? "Saving…" : "Save result to memory"}
        </button>
        <span className={`text-xs ${status.kind === "error" || !valid ? "text-cancel" : "text-harness"}`}>
          {!valid ? (validN ? "Shares must be 0 to 100% and add up to no more than 100%." : "Enter at least 5 users in the test.") : status.text}
        </span>
      </div>
    </form>
  );
}
