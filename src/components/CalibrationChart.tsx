// Backtest result: what the crowd predicted next to what real customers did, per segment.
import { MIN_ANSWER_KEY, MIN_SOLID_ANSWER_KEY } from "@/harness/guardrails/abstain";
import type { CaseCalibration } from "@/harness/types";
import { MixBar } from "./MixBar";

const CONFIDENCE_NOTE = {
  calibrated: { text: "Solid sample", cls: "text-harness" },
  low: { text: "Small sample", cls: "text-annoyed" },
  abstain: { text: "Too little evidence", cls: "text-cancel" },
} as const;

export function CalibrationChart({ calibration }: { calibration: CaseCalibration }) {
  const rows = [
    { key: "overall", label: "Everyone", predicted: calibration.overall.predicted, actual: calibration.overall.actual, tvd: calibration.overall.tvd, nActual: calibration.overall.nActual, nPredicted: calibration.overall.nPredicted },
    ...calibration.segments.map((s) => ({ key: s.segment, label: s.segment[0].toUpperCase() + s.segment.slice(1), ...s })),
  ];
  return (
    <div className="grid gap-4">
      {rows.map((row) => {
        const conf = CONFIDENCE_NOTE[row.nActual < MIN_ANSWER_KEY ? "abstain" : row.nActual < MIN_SOLID_ANSWER_KEY ? "low" : "calibrated"];
        return (
          <div key={row.key} className="grid grid-cols-[6.5rem_1fr_7.5rem] items-center gap-x-3 gap-y-1">
            <span className="row-span-2 text-sm font-semibold">{row.label}</span>
            <div className="grid grid-cols-[3.5rem_1fr] items-center gap-2">
              <span className="text-[11px] text-muted">Crowd</span>
              <MixBar mix={row.predicted} height={16} label={`${row.label}, crowd prediction`} />
            </div>
            <span className="row-span-2 text-right">
              <span className="block text-lg font-semibold leading-none">{Math.round(row.tvd * 100)} pts off</span>
              <span className={`text-[11px] ${conf.cls}`}>
                {conf.text} · {row.nActual} real
              </span>
            </span>
            <div className="grid grid-cols-[3.5rem_1fr] items-center gap-2">
              <span className="text-[11px] text-muted">Real</span>
              <MixBar mix={row.actual} height={16} label={`${row.label}, real reactions`} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
