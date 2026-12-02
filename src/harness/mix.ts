// Small, pure helpers for reaction mixes (shares of cancel / annoyed / fine).
import { REACTIONS, type Mix, type Reaction } from "./types";

export const emptyMix = (): Mix => ({ cancel: 0, annoyed: 0, fine: 0 });

export function mixOf(reactions: Reaction[]): Mix {
  const m = emptyMix();
  for (const r of reactions) m[r]++;
  return normalize(m);
}

export function normalize(m: Mix): Mix {
  const total = REACTIONS.reduce((s, r) => s + Math.max(0, m[r]), 0);
  if (total === 0) return emptyMix();
  return { cancel: Math.max(0, m.cancel) / total, annoyed: Math.max(0, m.annoyed) / total, fine: Math.max(0, m.fine) / total };
}

export const subtract = (a: Mix, b: Mix): Mix => ({ cancel: a.cancel - b.cancel, annoyed: a.annoyed - b.annoyed, fine: a.fine - b.fine });

/** Total variation distance: half the L1 gap. 0 = identical, 1 = disjoint. */
export const tvd = (a: Mix, b: Mix) => REACTIONS.reduce((s, r) => s + Math.abs(a[r] - b[r]), 0) / 2;

export function weightedMean(items: { mix: Mix; weight: number }[]): Mix {
  const total = items.reduce((s, i) => s + i.weight, 0);
  if (total === 0) return emptyMix();
  const out = emptyMix();
  for (const { mix, weight } of items) for (const r of REACTIONS) out[r] += (mix[r] * weight) / total;
  return out;
}

/** Remove a known bias, keep every share above a small floor, renormalize. */
export function correct(raw: Mix, bias: Mix): Mix {
  const floor = 0.01;
  return normalize({
    cancel: Math.max(floor, raw.cancel - bias.cancel),
    annoyed: Math.max(floor, raw.annoyed - bias.annoyed),
    fine: Math.max(floor, raw.fine - bias.fine),
  });
}

export const pct = (x: number) => `${Math.round(x * 100)}%`;
