"use client";
// The harness, made visible: every model call (model, retries, cache) and every guardrail decision.
import { useEffect, useRef } from "react";
import type { LogEntry } from "./useHarnessRun";
import { STAGES } from "./StageRail";

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

function TraceLine({ entry }: { entry: LogEntry }) {
  if (entry.kind === "stage") {
    const title = STAGES.find((s) => s.id === entry.stage)?.title;
    return <li className="border-t border-rule pt-2 text-[11px] font-semibold text-ink">{title} done</li>;
  }
  if (entry.kind === "trace") {
    const c = entry.call;
    const retries = c.attempts.filter((a) => a.outcome !== "ok").length;
    return (
      <li className="text-[11px] leading-snug">
        <span className="text-ink">{c.label}</span>
        <span className="block text-muted">
          {c.model ?? "no model"} · {c.cache === "hit" ? `replayed from cache (live run took ${seconds(c.originalMs ?? 0)})` : seconds(c.ms)}
          {retries > 0 ? ` · ${retries} fallback${retries > 1 ? "s" : ""}: ${c.attempts.filter((a) => a.outcome !== "ok").map((a) => `${a.model} ${a.outcome.split(":")[0]}`).join(", ")}` : ""}
        </span>
      </li>
    );
  }
  return (
    <li className="grid grid-cols-[0.9rem_1fr] gap-1 text-[11px] leading-snug">
      <span className={entry.passed ? "text-harness" : "text-cancel"} aria-label={entry.passed ? "passed" : "blocked"}>
        {entry.passed ? "✓" : "✕"}
      </span>
      <span>
        <span className={entry.passed ? "text-harness" : "text-cancel"}>{entry.rule}</span> <span className="text-muted">{entry.detail}</span>
      </span>
    </li>
  );
}

export function TracePanel({ log, running }: { log: LogEntry[]; running: boolean }) {
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [log.length]);

  const blocked = log.filter((l) => l.kind === "guardrail" && !l.passed).length;
  const calls = log.filter((l) => l.kind === "trace").length;

  return (
    <section aria-label="Harness trace" className="flex h-full min-h-0 flex-col">
      <header className="mb-2 flex items-baseline justify-between">
        <h2 className="text-sm font-semibold">Harness trace</h2>
        <span className="text-[11px] text-muted">
          {calls} model calls · {blocked} blocked
        </span>
      </header>
      {log.length === 0 ? (
        <p className="text-xs leading-relaxed text-muted">Every model call, retry, cache hit and guardrail decision shows up here while the harness runs.</p>
      ) : (
        <ol className="scroll-thin min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1 font-mono" aria-live={running ? "polite" : "off"}>
          {log.map((entry) => (
            <TraceLine key={entry.id} entry={entry} />
          ))}
          <li ref={end} aria-hidden />
        </ol>
      )}
    </section>
  );
}
