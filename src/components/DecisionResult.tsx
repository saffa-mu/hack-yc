"use client";
// The user's decision: corrected reaction at each tested price, the plan, and the no-harness contrast.
import { useState } from "react";
import { pct } from "@/harness/mix";
import type { Confidence, HarnessEvent, Prescription } from "@/harness/types";
import { MixBar, REACTION_COLOR } from "./MixBar";

type Decision = Extract<HarnessEvent, { type: "decision" }>;

const CONFIDENCE: Record<Confidence, { label: string; cls: string }> = {
  calibrated: { label: "Calibrated", cls: "bg-harness text-sheet" },
  low: { label: "Low confidence", cls: "bg-annoyed text-sheet" },
  abstain: { label: "Abstained", cls: "bg-cancel text-sheet" },
};

const money = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;

export function VariantTable({ decision }: { decision: Decision }) {
  return (
    <div className="grid gap-3">
      {decision.variants.map((v, i) => {
        const chosen = decision.recommended === i;
        return (
          <div key={v.price} className={`grid grid-cols-[5.5rem_1fr_7rem] items-center gap-3 rounded-md px-2 py-2 ${chosen ? "bg-harness-soft" : ""}`}>
            <span className="text-xl font-semibold leading-none">
              {money(v.price)}
              {chosen ? <span className="block pt-1 text-[11px] font-medium text-harness">Recommended</span> : null}
            </span>
            <div className="relative">
              <MixBar mix={v.corrected} height={22} label={`At ${money(v.price)}, corrected`} />
              {/* Uncorrected cancel share, so the correction itself is visible. */}
              <span
                className="absolute -bottom-1.5 top-[-6px] w-0.5 bg-ink"
                style={{ left: `calc(${v.raw.cancel * 100}% - 1px)` }}
                title={`Before correction: ${pct(v.raw.cancel)} would cancel`}
              />
            </div>
            <span className="text-right text-xs text-muted">
              <span className="block text-sm font-semibold" style={{ color: REACTION_COLOR.cancel }}>
                {pct(v.corrected.cancel)} cancel
              </span>
              was {pct(v.raw.cancel)} raw
            </span>
          </div>
        );
      })}
      <p className="text-[11px] text-muted">Bars are corrected by the calibration memory. The black tick marks the crowd&apos;s raw cancel share before correction.</p>
    </div>
  );
}

export function ConfidenceBadge({ confidence }: { confidence: Confidence }) {
  const c = CONFIDENCE[confidence];
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${c.cls}`}>{c.label}</span>;
}

export function PrescriptionCard({ prescription, abstainReason }: { prescription: Prescription | null; abstainReason?: string }) {
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  if (!prescription) {
    return (
      <div className="rounded-md border-2 border-cancel/60 bg-sheet p-4">
        <p className="text-lg font-semibold">Not enough evidence to advise you.</p>
        <p className="mt-1 text-sm text-muted">{abstainReason}</p>
        <p className="mt-2 text-sm">Run a small A/B test and enter the result below. The next run will be calibrated with it.</p>
      </div>
    );
  }
  const verdictLabel = { ship: "Ship it", "ship-modified": "Ship a smaller change", hold: "Hold the price" }[prescription.verdict];
  return (
    <div className="grid gap-4">
      <div>
        <p className="text-sm font-semibold text-harness">{verdictLabel}</p>
        <p className="text-2xl font-semibold leading-tight tracking-tight">{prescription.headline}</p>
        <p className="mt-2 max-w-[68ch] text-sm leading-relaxed text-ink/85">{prescription.rationale}</p>
        {prescription.citedPersonaIds.length ? <p className="mt-1 text-xs text-muted">Grounded in personas {prescription.citedPersonaIds.join(", ")}</p> : null}
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-md border border-rule bg-sheet/70 p-3 text-sm">
        {(
          [
            ["Test on", prescription.abTest.cohort],
            ["For", prescription.abTest.duration],
            ["Watch", prescription.abTest.primaryMetric],
            ["Stop if", prescription.abTest.stopRule],
          ] as const
        ).map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-muted">{k}</dt>
            <dd className="leading-snug">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="rounded-md border border-rule bg-sheet p-4">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-xs text-muted">Draft announcement</p>
          <button
            type="button"
            className="rounded border border-rule px-2 py-0.5 text-xs hover:border-ink"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(`${prescription.announcement.subject}\n\n${prescription.announcement.body}`);
                setCopied("copied");
              } catch {
                setCopied("failed"); // Clipboard needs a secure context and permission.
              }
              setTimeout(() => setCopied("idle"), 1800);
            }}
          >
            {copied === "copied" ? "Copied" : copied === "failed" ? "Select and copy" : "Copy"}
          </button>
        </div>
        <p className="font-semibold">{prescription.announcement.subject}</p>
        <p className="quote mt-1 whitespace-pre-line text-[15px] not-italic">{prescription.announcement.body}</p>
      </div>
    </div>
  );
}

export function Contrast({ bare, decision }: { bare: string; decision: Decision }) {
  const chosen = decision.recommended !== null ? decision.variants[decision.recommended] : decision.variants[0];
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="rounded-md border border-dashed border-ink/30 p-4">
        <p className="text-xs text-muted">The same question to the bare model: one prompt, no evidence, no backtest</p>
        <p className="mt-2 text-sm leading-relaxed">{bare}</p>
        <p className="mt-3 text-xs text-cancel">No sources · no error bars · no way to check it</p>
      </div>
      <div className="rounded-md border border-ink/70 bg-sheet p-4">
        <p className="text-xs text-muted">Clarion, with the harness</p>
        <p className="mt-2 text-sm leading-relaxed">
          At {money(chosen.price)}, {pct(chosen.corrected.cancel)} of this crowd would cancel after correcting for the error measured on a real past change. The
          crowd&apos;s raw answer was {pct(chosen.raw.cancel)}.
        </p>
        <p className="mt-3 flex items-center gap-2 text-xs text-harness">
          <ConfidenceBadge confidence={decision.confidence} /> every belief cited · segment-level · backtested
        </p>
      </div>
    </div>
  );
}
