"use client";
import { useMemo, useState } from "react";
import type { BiasProbeResult } from "@/harness/evals/biasProbe";
import { PRESETS } from "@/harness/presets";
import { SEGMENTS, type DecisionInput, type MemorySummary, type Mix, type Segment } from "@/harness/types";
import { CalibrationChart } from "./CalibrationChart";
import { CrowdGrid } from "./CrowdGrid";
import { ConfidenceBadge, Contrast, PrescriptionCard, VariantTable } from "./DecisionResult";
import { DecisionForm } from "./DecisionForm";
import { FeedbackBox } from "./FeedbackBox";
import { MixLegend } from "./MixBar";
import { StageRail } from "./StageRail";
import { TracePanel } from "./TracePanel";
import { useHarnessRun } from "./useHarnessRun";

function Section({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="border-t border-rule pt-5">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Lab({ initialMemory, biasProbe }: { initialMemory: MemorySummary; biasProbe: BiasProbeResult | null }) {
  const [decision, setDecision] = useState<DecisionInput>(PRESETS[0].decision);
  const [caseId, setCaseId] = useState<string>("heroku-free-tier");
  const [view, setView] = useState<"backtest" | "decision" | null>(null);
  const { state, run, stop, setMemory } = useHarnessRun(initialMemory);
  const running = state.status === "running";
  const memory = state.memory ?? initialMemory;

  const pick = state.decision ? (state.decision.recommended ?? 0) : 0;
  const crowdView = view ?? (state.decision ? "decision" : "backtest");
  const shownReactions =
    crowdView === "decision" && state.decision
      ? state.decision.reactions.filter((r) => r.variant === pick)
      : (state.backtest?.reactions ?? null);

  const predictedBySegment = useMemo(() => {
    const v = state.decision?.variants[pick];
    return Object.fromEntries(SEGMENTS.map((s) => [s, v?.bySegment.find((b) => b.segment === s)?.corrected ?? { cancel: 0, annoyed: 0, fine: 0 }])) as Record<Segment, Mix>;
  }, [state.decision, pick]);

  const startRun = () => {
    setView(null);
    void run({ caseId, decision });
  };

  const sourceUrl = (commentId: string) => `https://news.ycombinator.com/item?id=${commentId.replace(/^hn-/, "")}`;

  return (
    <div className="grid h-screen grid-cols-[23.5rem_minmax(0,1fr)_20rem] grid-rows-[auto_minmax(0,1fr)] max-lg:h-auto max-lg:grid-cols-1">
      <header className="col-span-full flex items-end justify-between gap-6 border-b border-ink/80 bg-paper/90 px-6 pb-3 pt-4 backdrop-blur">
        <div className="flex items-baseline gap-4">
          <h1 className="flex items-center gap-2 text-[2rem] font-extrabold leading-none tracking-[-0.03em]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="" width={26} height={26} className="translate-y-px" />
            Clarion
          </h1>
          <p className="max-w-[60ch] text-sm text-muted">Test a price change on simulated customers that first had to predict a real one.</p>
        </div>
        <div className="flex items-center gap-4 text-xs text-muted">
          <span title={memory.path}>
            Memory: <span className="font-semibold text-ink">{memory.cases.length} backtests</span>, <span className="font-semibold text-ink">{memory.feedbackCount} A/B results</span>
          </span>
          {biasProbe ? (
            <span title={biasProbe.variants.map((v) => `${v.id}: ${Math.round(v.shift * 100)} pts`).join(", ")}>
              Bias probe:{" "}
              <span className={`font-semibold ${biasProbe.passed ? "text-harness" : "text-cancel"}`}>
                {biasProbe.passed ? "passed" : "failed"}, max shift {Math.round(biasProbe.maxShift * 100)} pts
              </span>
            </span>
          ) : null}
        </div>
      </header>

      <aside className="scroll-thin overflow-y-auto border-r border-rule bg-sheet/50 px-6 py-5">
        <h2 className="mb-3 text-sm font-semibold">Your price change</h2>
        <DecisionForm
          decision={decision}
          caseId={caseId}
          running={running}
          onChange={setDecision}
          onCase={setCaseId}
          onRun={startRun}
          onStop={stop}
        />
        <div className="mt-6">
          <StageRail stages={state.stages} />
        </div>
      </aside>

      <main className="scroll-thin overflow-y-auto px-8 py-6">
        <div className="mx-auto grid max-w-[60rem] gap-8">
          {state.status === "idle" ? (
            <div className="grid gap-3 pb-2">
              <p className="max-w-[24ch] text-[2.6rem] font-semibold leading-[1.05] tracking-[-0.025em]">Before it advises you, the crowd has to predict a price change that already happened.</p>
              <p className="max-w-[62ch] text-[15px] leading-relaxed text-muted">
                Clarion builds simulated customers only from real public comments, shows them a real past price change with the name hidden, and scores them against
                what customers actually said afterwards. It stores that error, corrects for it on your decision, and says so when the evidence is too thin to advise.
              </p>
              {memory.holdout.length ? (
                <div className="mt-3 grid max-w-[44rem] gap-px overflow-hidden rounded-md border border-rule bg-rule sm:grid-cols-2">
                  {memory.holdout.map((h) => (
                    <div key={h.caseId} className="bg-sheet px-4 py-3">
                      <p className="flex items-baseline gap-2 leading-none">
                        <span className="text-[2rem] font-semibold text-cancel line-through decoration-2">{Math.round(h.before * 100)}</span>
                        <span className="text-muted">to</span>
                        <span className="text-[2rem] font-extrabold text-harness">{Math.round(h.after * 100)}</span>
                        <span className="text-sm text-muted">pts off</span>
                      </p>
                      <p className="mt-1.5 text-xs leading-snug text-muted">
                        The {h.product} prediction, corrected using only what Clarion learned from the other backtest.
                      </p>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {state.status === "error" ? (
            <div role="alert" className="flex items-start justify-between gap-4 rounded-md border-2 border-cancel/70 bg-sheet p-4 text-sm">
              <div>
                <p className="font-semibold">The run didn&apos;t finish.</p>
                <p className="text-muted">{state.error}</p>
              </div>
              <button type="button" onClick={startRun} className="shrink-0 rounded bg-ink px-3 py-1.5 text-xs font-semibold text-sheet">
                Run again
              </button>
            </div>
          ) : null}

          {state.status === "stopped" ? (
            <div role="status" className="flex items-center justify-between gap-4 rounded-md border border-rule bg-sheet p-4 text-sm">
              <p>
                <span className="font-semibold">You stopped the run.</span> <span className="text-muted">Nothing was saved from the unfinished steps.</span>
              </p>
              <button type="button" onClick={startRun} className="shrink-0 rounded border border-ink px-3 py-1.5 text-xs font-semibold">
                Run again
              </button>
            </div>
          ) : null}

          {state.evidence ? (
            <Section
              title={`The evidence: what ${state.evidence.product} customers said before the change`}
              aside={<span className="text-xs text-muted">Hacker News · usernames removed</span>}
            >
              <ul className="grid gap-4 md:grid-cols-3">
                {state.evidence.samples.slice(0, 3).map((s) => (
                  <li key={s.id} className="grid content-start gap-1.5">
                    <p className="quote line-clamp-4 text-[15px]">“{s.text}”</p>
                    <a className="text-xs text-harness underline decoration-harness/40 underline-offset-2" href={sourceUrl(s.id)} target="_blank" rel="noreferrer">
                      {new Date(s.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                    </a>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}

          <Section
            title="The crowd"
            aside={
              state.decision ? (
                <div className="flex gap-1 text-xs" role="group" aria-label="Crowd view">
                  {(["backtest", "decision"] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setView(v)}
                      aria-pressed={crowdView === v}
                      className={`rounded-full border px-2.5 py-1 ${crowdView === v ? "border-ink bg-ink text-sheet" : "border-rule"}`}
                    >
                      {v === "backtest" ? "Reacting to the past change" : `Reacting to your change at $${state.decision!.variants[pick].price}`}
                    </button>
                  ))}
                </div>
              ) : state.evidence ? (
                <span className="text-xs text-muted">
                  Built from {state.evidence.usedCount} of {state.evidence.beforeCount} comments written before {state.evidence.cutoff}
                </span>
              ) : null
            }
          >
            <CrowdGrid personas={state.crowd?.personas ?? null} reactions={shownReactions} rejected={state.crowd?.rejections.length ?? 0} sourceUrl={sourceUrl} />
            <div className="mt-3">
              <MixLegend />
            </div>
          </Section>

          {state.backtest ? (
            <Section title="The past change, with the name hidden">
              <p className="quote max-w-[68ch] text-lg">“{state.backtest.change}”</p>
            </Section>
          ) : null}

          {state.calibration ? (
            <Section
              title="Backtest: the crowd's prediction against what really happened"
              aside={<span className="text-xs text-muted">{state.answerKey ? `${state.answerKey.relevant} real reactions from ${state.answerKey.labelled} later comments` : null}</span>}
            >
              <CalibrationChart calibration={state.calibration.calibration} />
              <p className="mt-3 text-xs text-muted">
                Saved to {memory.path}. Each segment&apos;s error becomes the correction for your decision below.
              </p>
              {memory.holdout.length ? (
                <div className="mt-4 grid gap-2 rounded-md border border-harness/40 bg-harness-soft/50 p-3">
                  <p className="text-sm font-semibold text-harness">Does the correction work on a change it has never seen?</p>
                  {memory.holdout.map((h) => (
                    <p key={h.caseId} className="text-sm">
                      Correcting the {h.product} prediction using only the other backtest&apos;s errors moves it from{" "}
                      <span className="font-semibold">{Math.round(h.before * 100)} pts off</span> to{" "}
                      <span className={`font-semibold ${h.after < h.before ? "text-harness" : "text-cancel"}`}>{Math.round(h.after * 100)} pts off</span>.
                    </p>
                  ))}
                </div>
              ) : null}
            </Section>
          ) : null}

          {state.decision ? (
            <Section title={`Your change: ${state.decision.input.product}`} aside={<ConfidenceBadge confidence={state.decision.confidence} />}>
              <VariantTable decision={state.decision} />
            </Section>
          ) : null}

          {state.prescription ? (
            <Section title="What to do next">
              <PrescriptionCard prescription={state.prescription.prescription} abstainReason={state.prescription.abstainReason} />
            </Section>
          ) : null}

          {state.bare && state.decision ? (
            <Section title="Why the harness matters">
              <Contrast bare={state.bare} decision={state.decision} />
            </Section>
          ) : null}

          {state.decision && state.status !== "running" ? (
            <Section title="Ran the A/B test? Teach the crowd">
              <FeedbackBox predicted={predictedBySegment} onSaved={setMemory} />
            </Section>
          ) : null}

          <footer className="border-t border-rule pb-8 pt-4 text-xs leading-relaxed text-muted">
            Limits: online commenters skew vocal and negative, and Clarion predicts stated reactions, not measured churn. The backtest error and your A/B results are how it
            corrects for both. Evidence: public Hacker News comments via the Algolia API, usernames removed.
          </footer>
        </div>
      </main>

      <aside className="min-h-0 border-l border-rule bg-sheet/60 px-4 py-5">
        <TracePanel log={state.log} running={running} />
      </aside>
    </div>
  );
}
