import type { Plan, PlanId } from "./plans"
import { planById } from "./plans"
import type { BillingMode } from "./paddle"
import { isOpenSubscription, type SubscriptionRow } from "./subscriptions"

export type CheckoutStart = { subscriptionId: string; plan: Plan; mode: BillingMode }

type Store = {
  insertPending: (input: { organizationId: string; planId: PlanId; provider: "paddle" | "development-simulator"; amountPaise: number }) => Promise<{ id: string }>
}

/**
 * Opens a pending subscription row, but only when the workspace does not already have an in-force or mid-checkout
 * subscription. Nothing is charged here: Paddle.js opens the overlay on the pay page and the signed webhook activates
 * the row. The development simulator waits for an explicit confirm and exists outside production only.
 */
export async function startSubscriptionCheckout(
  input: { organizationId: string; planId: unknown; mode: BillingMode; existing?: SubscriptionRow | null },
  store: Store,
): Promise<CheckoutStart | "invalid-plan" | "unconfigured" | "already-subscribed"> {
  const plan = planById(input.planId)
  if (!plan) return "invalid-plan"
  if (input.mode.kind === "unconfigured") return "unconfigured"
  if (isOpenSubscription(input.existing)) return "already-subscribed"
  const pending = await store.insertPending({
    organizationId: input.organizationId,
    planId: plan.id,
    provider: input.mode.kind === "paddle" ? "paddle" : "development-simulator",
    amountPaise: plan.amountPaise,
  })
  return { subscriptionId: pending.id, plan, mode: input.mode }
}
