"use server"

import { redirect } from "next/navigation"

import { getSessionIdentity } from "@/server/auth/session"
import { startSubscriptionCheckout } from "@/server/billing/checkout"
import { billingMode } from "@/server/billing/paddle"
import { planById } from "@/server/billing/plans"
import { activateSimulatedSubscription, insertPendingSubscription, openSubscription, readSubscriptionForOrg } from "@/server/billing/subscriptions"

export async function startCheckout(formData: FormData): Promise<void> {
  const plan = planById(formData.get("planId"))
  const identity = await getSessionIdentity()
  const next = `/billing?plan=${plan?.id ?? "growth"}`
  if (!identity) redirect(`/sign-in?next=${encodeURIComponent(next)}`)
  let result: Awaited<ReturnType<typeof startSubscriptionCheckout>>
  try {
    const existing = await openSubscription(identity.organizationId)
    result = await startSubscriptionCheckout(
      { organizationId: identity.organizationId, planId: plan?.id, mode: billingMode(), existing },
      { insertPending: (input) => insertPendingSubscription(input) },
    )
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && (error as { code?: string }).code === "23505") {
      redirect("/billing?error=already-subscribed")
    }
    console.error("checkout failed")
    redirect("/billing?error=unavailable")
  }
  if (result === "already-subscribed") redirect("/billing?error=already-subscribed")
  if (typeof result === "string") redirect(`/billing?error=${result}`)
  redirect(`/billing/pay?subscription=${result.subscriptionId}`)
}

/** Development simulator only. Production and any Paddle-configured process refuse it. */
export async function confirmSimulatedPayment(formData: FormData): Promise<void> {
  if (process.env.NODE_ENV === "production" || billingMode().kind !== "simulator") redirect("/billing?error=unconfigured")
  const identity = await getSessionIdentity()
  if (!identity) redirect("/sign-in?next=/billing")
  const subscriptionId = String(formData.get("subscriptionId") ?? "")
  const row = await readSubscriptionForOrg(subscriptionId, identity.organizationId)
  if (!row || row.provider !== "development-simulator") redirect("/billing?error=invalid")
  await activateSimulatedSubscription(row.id)
  redirect("/billing?paid=1")
}
