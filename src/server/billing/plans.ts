export const PLAN_IDS = ["starter", "growth"] as const
export type PlanId = (typeof PLAN_IDS)[number]

export type Plan = {
  id: PlanId
  name: string
  amountPaise: number
  priceLabel: string
  summary: string
}

/** Placeholder INR prices per brand per month, in paise; set your own. Both plans buy the same V1 measurement. */
export const PLANS: readonly Plan[] = [
  {
    id: "starter",
    name: "Starter",
    amountPaise: 100_000,
    priceLabel: "₹1,000",
    summary: "One brand. City-level measurement on ChatGPT, Google AI Overviews and Claude, then a remeasure after you change the site.",
  },
  {
    id: "growth",
    name: "Growth",
    amountPaise: 200_000,
    priceLabel: "₹2,000",
    summary: "The same measurement for a brand that wants the weekly remeasure on the calendar. The weekly control is not yet locked to this plan.",
  },
]

export function planById(value: unknown): Plan | null {
  return PLANS.find((plan) => plan.id === value) ?? null
}

export function formatInrFromPaise(amountPaise: number): string {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amountPaise / 100)
}
