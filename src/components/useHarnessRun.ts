"use client";
// Client side of the loop: POSTs a run, reads the event stream, folds events into view state.
import { useCallback, useReducer, useRef } from "react";
import type { CallTrace, DecisionInput, GuardrailRule, HarnessEvent, MemorySummary, StageId } from "@/harness/types";

type Ev<T extends HarnessEvent["type"]> = Extract<HarnessEvent, { type: T }>;

export type LogEntry =
  | { id: number; kind: "trace"; call: CallTrace }
  | { id: number; kind: "guardrail"; rule: GuardrailRule | "brand-mask" | "temporal" | "schema" | "abstain"; detail: string; passed: boolean }
  | { id: number; kind: "stage"; stage: StageId; summary?: string };

export interface RunState {
  status: "idle" | "running" | "done" | "stopped" | "error";
  stages: Partial<Record<StageId, { status: "running" | "done" | "failed"; summary?: string }>>;
  log: LogEntry[];
  evidence?: Ev<"evidence">;
  crowd?: Ev<"crowd">;
  backtest?: Ev<"backtest">;
  answerKey?: Ev<"answer-key">;
  calibration?: Ev<"calibration">;
  decision?: Ev<"decision">;
  prescription?: Ev<"prescription">;
  bare?: string;
  error?: string;
  ms?: number;
  memory?: MemorySummary;
}

type Action = HarnessEvent | { type: "reset" } | { type: "stream-end" } | { type: "stopped" } | { type: "memory"; memory: MemorySummary };

const initial: RunState = { status: "idle", stages: {}, log: [] };

/** When a run ends early, no stage may keep spinning: failed runs mark it failed, stopped runs clear it. */
function settle(stages: RunState["stages"], to: "failed" | null): RunState["stages"] {
  const out: RunState["stages"] = {};
  for (const [id, st] of Object.entries(stages) as [StageId, NonNullable<RunState["stages"][StageId]>][]) {
    if (st.status !== "running") out[id] = st;
    else if (to) out[id] = { ...st, status: to };
  }
  return out;
}

/** Turns low-level failures into a sentence that says what happened and what to do. */
function friendly(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/failed to fetch|networkerror|load failed/i.test(msg)) return "Couldn't reach the server. Check your connection and run it again.";
  return msg || "Something went wrong. Run it again.";
}

function reduce(s: RunState, a: Action): RunState {
  const id = s.log.length;
  switch (a.type) {
    case "reset":
      return { ...initial, status: "running", memory: s.memory };
    case "stream-end":
      // A stream that closes without a "done" event was cut off (server restart, timeout, network).
      return s.status === "running"
        ? { ...s, status: "error", stages: settle(s.stages, "failed"), error: "The connection closed before the run finished. Run it again; finished steps replay from the cache." }
        : s;
    case "stopped":
      return s.status === "running" ? { ...s, status: "stopped", stages: settle(s.stages, null) } : s;
    case "memory":
      return { ...s, memory: a.memory };
    case "stage": {
      const log = a.status === "done" ? [...s.log, { id, kind: "stage" as const, stage: a.stage, summary: a.summary }] : s.log;
      return { ...s, stages: { ...s.stages, [a.stage]: { status: a.status, summary: a.summary } }, log };
    }
    case "trace":
      return { ...s, log: [...s.log, { id, kind: "trace", call: a.call }] };
    case "guardrail":
      return { ...s, log: [...s.log, { id, kind: "guardrail", rule: a.rule, detail: a.detail, passed: a.passed }] };
    case "evidence":
      return { ...s, evidence: a };
    case "crowd":
      return { ...s, crowd: a };
    case "backtest":
      return { ...s, backtest: a };
    case "answer-key":
      return { ...s, answerKey: a };
    case "calibration":
      return { ...s, calibration: a, memory: a.memory };
    case "decision":
      return { ...s, decision: a };
    case "prescription":
      return { ...s, prescription: a };
    case "bare":
      return { ...s, bare: a.text };
    case "error":
      return { ...s, status: "error", stages: settle(s.stages, "failed"), error: a.message };
    case "done":
      return { ...s, status: "done", ms: a.ms };
  }
}

export function useHarnessRun(initialMemory: MemorySummary) {
  const [state, dispatch] = useReducer(reduce, { ...initial, memory: initialMemory });
  const abort = useRef<AbortController | null>(null);

  const run = useCallback(async (body: { caseId: string; decision: DecisionInput }) => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    dispatch({ type: "reset" });
    try {
      const res = await fetch("/api/run", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        dispatch({ type: "error", message: j.error ?? `The run could not start (HTTP ${res.status}). Run it again.` });
        return;
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        let cut: number;
        while ((cut = buffer.indexOf("\n\n")) >= 0) {
          const chunk = buffer.slice(0, cut);
          buffer = buffer.slice(cut + 2);
          if (!chunk.startsWith("data: ")) continue;
          let event: HarnessEvent;
          try {
            event = JSON.parse(chunk.slice(6)) as HarnessEvent;
          } catch {
            continue; // A malformed event is skipped rather than ending the run.
          }
          dispatch(event);
        }
      }
      dispatch({ type: "stream-end" });
    } catch (e) {
      if (!controller.signal.aborted) dispatch({ type: "error", message: friendly(e) });
    }
  }, []);

  const stop = useCallback(() => {
    abort.current?.abort();
    dispatch({ type: "stopped" });
  }, []);

  const setMemory = useCallback((memory: MemorySummary) => dispatch({ type: "memory", memory }), []);

  return { state, run, stop, setMemory };
}
