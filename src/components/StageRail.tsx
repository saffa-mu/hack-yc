import type { StageId } from "@/harness/types";
import type { RunState } from "./useHarnessRun";

/** The pipeline is a real sequence, and each step names which part of the harness does the work. */
export const STAGES: { id: StageId; title: string; part: string }[] = [
  { id: "evidence", title: "Collect evidence", part: "Tool · date check" },
  { id: "crowd", title: "Build the crowd", part: "Tool · cite-or-reject" },
  { id: "backtest", title: "Backtest a past change", part: "Loop · brand mask" },
  { id: "answer-key", title: "Read what really happened", part: "Tool" },
  { id: "calibrate", title: "Measure the error", part: "Memory" },
  { id: "decide", title: "Test your decision", part: "Loop · memory" },
  { id: "prescribe", title: "Prescribe or abstain", part: "Guardrail" },
];

export function StageRail({ stages }: { stages: RunState["stages"] }) {
  return (
    <ol className="space-y-0.5" aria-label="Harness pipeline">
      {STAGES.map((s, i) => {
        const st = stages[s.id];
        const status = st?.status ?? "waiting";
        return (
          <li key={s.id} className="grid grid-cols-[1.75rem_1fr] gap-2 py-1.5" aria-current={status === "running" ? "step" : undefined}>
            <span
              className={`mt-0.5 flex size-6 items-center justify-center rounded-full border text-xs font-semibold transition-colors duration-300 ${
                status === "done"
                  ? "border-ink bg-ink text-sheet"
                  : status === "running"
                    ? "animate-pulse border-harness bg-harness-soft text-harness"
                    : status === "failed"
                      ? "border-cancel text-cancel"
                      : "border-rule text-muted"
              }`}
            >
              {i + 1}
            </span>
            <div className="min-w-0">
              <div className="flex items-baseline justify-between gap-2">
                <span className={`text-sm font-semibold ${status === "waiting" ? "text-muted" : "text-ink"}`}>{s.title}</span>
                <span className="shrink-0 text-[11px] text-harness">{s.part}</span>
              </div>
              {st?.summary ? <p className="text-xs leading-snug text-muted">{st.summary}</p> : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
