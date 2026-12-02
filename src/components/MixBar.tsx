import { pct } from "@/harness/mix";
import { REACTIONS, type Mix, type Reaction } from "@/harness/types";

export const REACTION_COLOR: Record<Reaction, string> = {
  cancel: "var(--color-cancel)",
  annoyed: "var(--color-annoyed)",
  fine: "var(--color-fine)",
};

export const REACTION_LABEL: Record<Reaction, string> = {
  cancel: "Would cancel",
  annoyed: "Annoyed, stays",
  fine: "Fine with it",
};

/** One stacked bar of reaction shares. Labels sit inside segments wide enough to hold them. */
export function MixBar({ mix, height = 22, label, faded = false }: { mix: Mix; height?: number; label?: string; faded?: boolean }) {
  const description = REACTIONS.map((r) => `${REACTION_LABEL[r]} ${pct(mix[r])}`).join(", ");
  return (
    <div className="flex w-full overflow-hidden rounded-[3px]" style={{ height, opacity: faded ? 0.45 : 1 }} role="img" aria-label={`${label ?? "Reaction mix"}: ${description}`}>
      {REACTIONS.map((r) => (
        <div
          key={r}
          className="flex items-center justify-center text-[11px] font-medium text-white transition-[width] duration-700 ease-out"
          style={{ width: `${mix[r] * 100}%`, background: REACTION_COLOR[r] }}
        >
          {mix[r] >= 0.12 && height >= 18 ? pct(mix[r]) : ""}
        </div>
      ))}
    </div>
  );
}

export function MixLegend() {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
      {REACTIONS.map((r) => (
        <span key={r} className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-full" style={{ background: REACTION_COLOR[r] }} />
          {REACTION_LABEL[r]}
        </span>
      ))}
    </div>
  );
}
