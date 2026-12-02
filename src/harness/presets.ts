import type { DecisionInput } from "./types";

/** Example decisions a founder might test. Each one also runs live with any inputs. */
export const PRESETS: { id: string; label: string; decision: DecisionInput }[] = [
  {
    id: "kill-free-tier",
    label: "Remove the free tier",
    decision: {
      product: "Our app-hosting platform",
      unit: "month",
      currentPrice: 0,
      newPrice: 7,
      details: "The free plan ends in 60 days; free apps are paused unless they upgrade.",
    },
  },
  {
    id: "raise-pro",
    label: "Raise the Pro plan",
    decision: {
      product: "Our managed Postgres service",
      unit: "month",
      currentPrice: 25,
      newPrice: 39,
      details: "Existing customers keep the old price for three months.",
    },
  },
  {
    id: "per-seat",
    label: "Charge per seat",
    decision: {
      product: "Our CI/CD service",
      unit: "user per month",
      currentPrice: 9,
      newPrice: 15,
      details: "Teams pay for every member instead of one flat team fee.",
    },
  },
];
