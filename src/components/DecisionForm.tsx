"use client";
import { PRESETS } from "@/harness/presets";
import type { DecisionInput } from "@/harness/types";

export const BACKTEST_CASES = [
  { id: "heroku-free-tier", label: "Heroku ends its free plan, Aug 2022" },
  { id: "docker-free-team", label: "Docker ends free team orgs, Mar 2023" },
] as const;

export function DecisionForm({
  decision,
  caseId,
  running,
  onChange,
  onCase,
  onRun,
  onStop,
}: {
  decision: DecisionInput;
  caseId: string;
  running: boolean;
  onChange: (d: DecisionInput) => void;
  onCase: (id: string) => void;
  onRun: () => void;
  onStop: () => void;
}) {
  const field = "w-full rounded border border-rule bg-sheet px-2 py-1.5 text-sm focus:border-ink";
  const set = <K extends keyof DecisionInput>(k: K, v: DecisionInput[K]) => onChange({ ...decision, [k]: v });
  const valid = decision.product.trim().length >= 2 && decision.newPrice !== decision.currentPrice;

  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && !running) onRun();
      }}
    >
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Example decisions">
        {PRESETS.map((p) => {
          const active = JSON.stringify(p.decision) === JSON.stringify(decision);
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onChange(p.decision)}
              aria-pressed={active}
              className={`rounded-full border px-2.5 py-1 text-xs ${active ? "border-ink bg-ink text-sheet" : "border-rule hover:border-ink"}`}
            >
              {p.label}
            </button>
          );
        })}
      </div>
      <label className="grid gap-1 text-xs text-muted">
        Product
        <input className={field} value={decision.product} onChange={(e) => set("product", e.target.value)} maxLength={80} />
      </label>
      <div className="grid grid-cols-3 gap-2">
        <label className="grid gap-1 text-xs text-muted">
          Now ($)
          <input className={field} type="number" min={0} step="0.5" value={decision.currentPrice} onChange={(e) => set("currentPrice", Number(e.target.value))} />
        </label>
        <label className="grid gap-1 text-xs text-muted">
          New ($)
          <input className={field} type="number" min={0} step="0.5" value={decision.newPrice} onChange={(e) => set("newPrice", Number(e.target.value))} />
        </label>
        <label className="grid gap-1 text-xs text-muted">
          Per
          <input className={field} value={decision.unit} onChange={(e) => set("unit", e.target.value)} maxLength={30} />
        </label>
      </div>
      <label className="grid gap-1 text-xs text-muted">
        What changes
        <textarea className={`${field} resize-none`} rows={2} value={decision.details} onChange={(e) => set("details", e.target.value)} maxLength={300} />
      </label>
      <label className="grid gap-1 text-xs text-muted">
        Prove the crowd on
        <select className={field} value={caseId} onChange={(e) => onCase(e.target.value)}>
          {BACKTEST_CASES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      {running ? (
        <button type="button" onClick={onStop} className="rounded border-2 border-ink px-3 py-2 text-sm font-semibold">
          Stop the run
        </button>
      ) : (
        <button type="submit" disabled={!valid} className="rounded bg-ink px-3 py-2 text-sm font-semibold text-sheet hover:bg-harness disabled:opacity-40">
          Backtest the crowd, then test my change
        </button>
      )}
    </form>
  );
}
