"use client";
// The crowd as an instrument panel: one dot per verified persona, grouped by segment,
// coloured by how that persona reacted. Selecting a dot shows the evidence behind it.
import { motion } from "motion/react";
import { useState } from "react";
import { SEGMENTS, type Persona, type PersonaReaction, type Segment } from "@/harness/types";
import { REACTION_COLOR, REACTION_LABEL } from "./MixBar";

const SEGMENT_LABEL: Record<Segment, string> = { hobbyist: "Hobbyists", startup: "Startups", enterprise: "Enterprises" };
const PLACEHOLDER = 48;

export function CrowdGrid({
  personas,
  reactions,
  rejected,
  sourceUrl,
}: {
  personas: Persona[] | null;
  reactions: PersonaReaction[] | null;
  rejected: number;
  sourceUrl: (commentId: string) => string;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const byId = new Map(reactions?.map((r) => [r.personaId, r]) ?? []);
  const selected = personas?.find((p) => p.id === selectedId) ?? null;
  const selectedReaction = selected ? byId.get(selected.id) : undefined;

  if (!personas) {
    return (
      <div className="grid grid-cols-3 gap-6" aria-hidden>
        {SEGMENTS.map((s) => (
          <div key={s}>
            <p className="mb-2 text-xs text-muted">{SEGMENT_LABEL[s]}</p>
            <div className="flex flex-wrap gap-2">
              {Array.from({ length: PLACEHOLDER / 3 }, (_, i) => (
                <span key={i} className="size-7 rounded-full border border-dashed border-ink/25" />
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  let order = 0;
  return (
    <div>
      <div className="grid grid-cols-3 gap-6">
        {SEGMENTS.map((segment) => {
          const members = personas.filter((p) => p.segment === segment);
          return (
            <div key={segment}>
              <p className="mb-2 text-xs text-muted">
                {SEGMENT_LABEL[segment]} <span className="text-ink">{members.length}</span>
              </p>
              <div className="flex flex-wrap gap-2">
                {members.map((p) => {
                  const r = byId.get(p.id);
                  const delay = order++ * 0.025;
                  return (
                    <motion.button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedId(p.id === selectedId ? null : p.id)}
                      onMouseEnter={() => setSelectedId(p.id)}
                      aria-label={`${p.id}, ${segment}${r ? `, ${REACTION_LABEL[r.reaction]}` : ""}`}
                      aria-pressed={p.id === selectedId}
                      initial={{ scale: 0.4, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1, backgroundColor: r ? REACTION_COLOR[r.reaction] : "#f3f5f0" }}
                      transition={{ delay, duration: 0.35, ease: "easeOut" }}
                      className={`size-7 rounded-full border ${r ? "border-transparent" : "border-ink/40"} ${p.id === selectedId ? "ring-2 ring-ink ring-offset-2 ring-offset-sheet" : ""}`}
                    />
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-4 min-h-[7.5rem] rounded-md border border-rule bg-sheet/70 p-3 text-sm">
        {selected ? (
          <div className="grid gap-2">
            <p className="text-xs text-muted">
              <span className="font-semibold text-ink">{selected.id}</span> · {selected.segment} · price sensitivity {selected.priceSensitivity}
              {selectedReaction ? (
                <>
                  {" · "}
                  <span style={{ color: REACTION_COLOR[selectedReaction.reaction] }} className="font-semibold">
                    {REACTION_LABEL[selectedReaction.reaction]}
                  </span>
                </>
              ) : null}
            </p>
            <p className="leading-snug">{selected.profile}</p>
            {selectedReaction ? <p className="text-xs text-muted">Says: {selectedReaction.reason}</p> : null}
            <ul className="grid gap-1">
              {selected.beliefs.map((b) => (
                <li key={b.commentId + b.quote} className="text-[13px]">
                  <span className="quote">“{b.quote}”</span>{" "}
                  <a className="text-xs text-harness underline decoration-harness/40 underline-offset-2" href={sourceUrl(b.commentId)} target="_blank" rel="noreferrer">
                    source
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-muted">
            Point at any customer to see the real comments their beliefs are built from.
            {rejected > 0 ? ` ${rejected} draft beliefs or personas were rejected for missing or invented sources.` : ""}
          </p>
        )}
      </div>
    </div>
  );
}
