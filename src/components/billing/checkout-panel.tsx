import Link from "next/link"

import { Button } from "@/components/ui/button"
import { formatInrFromPaise, planById, PLANS, type PlanId } from "@/server/billing/plans"
import type { BillingMode } from "@/server/billing/paddle"
import type { OpenSubscriptionStatus, SubscriptionRow } from "@/server/billing/subscriptions"

export type CurrentPlan = {
  planId: PlanId
  status: OpenSubscriptionStatus
  periodEndLabel: string | null
  cancelScheduled: boolean
  continueHref: string | null
}

type CheckoutPanelProps = {
  selected: PlanId
  mode: BillingMode
  signedIn: boolean
  action: (formData: FormData) => void | Promise<void>
  notice?: string | null
  current?: CurrentPlan | null
}

const notices: Record<string, string> = {
  invalid: "Choose Starter or Growth and try again.",
  "invalid-plan": "Choose Starter or Growth and try again.",
  unconfigured: "Payments coming soon. Checkout is not open yet, so nothing was charged.",
  unavailable: "Checkout could not start. Nothing was charged.",
  paid: "Payment recorded. The workspace is active.",
  "already-subscribed": "This workspace already has a plan. A second checkout was not started.",
}

export function noticeFor(code: string | undefined): string | null {
  if (!code) return null
  return notices[code] ?? null
}

function modeLabel(mode: BillingMode): string {
  if (mode.kind === "paddle") return mode.environment === "production" ? "Paddle live" : "Paddle sandbox"
  if (mode.kind === "simulator") return "Development checkout. No charge."
  return "Payments coming soon. Checkout is not open yet."
}

export function currentPlanFromSubscription(row: SubscriptionRow, options: { dateLabel?: (iso: string) => string } = {}): CurrentPlan | null {
  if (row.status !== "pending" && row.status !== "active" && row.status !== "past_due" && row.status !== "paused") return null
  const dateLabel = options.dateLabel ?? ((iso: string) => new Date(iso).toLocaleDateString("en-IN"))
  return {
    planId: row.planId,
    status: row.status,
    periodEndLabel: row.currentPeriodEnd ? dateLabel(row.currentPeriodEnd) : null,
    cancelScheduled: Boolean(row.cancelScheduledAt),
    continueHref: row.status === "pending" ? `/billing/pay?subscription=${row.id}` : null,
  }
}

function currentCopy(current: CurrentPlan): string {
  const plan = planById(current.planId)?.name ?? "Your plan"
  const until = current.periodEndLabel ?? "the period end"
  switch (current.status) {
    case "active":
      return current.cancelScheduled
        ? `${plan} is active until ${until} and will not renew.`
        : `${plan} is active until ${until}.`
    case "pending":
      return `${plan} checkout is already open. Continue to payment to finish it; a second checkout was not started.`
    case "past_due":
      return `${plan} has a failed payment. Update the payment method from the Paddle receipt email.`
    case "paused":
      return `${plan} is paused.`
  }
}

export function CheckoutPanel({ selected, mode, signedIn, action, notice, current }: CheckoutPanelProps) {
  const plan = PLANS.find((item) => item.id === selected) ?? PLANS[1]
  const highlight = current?.planId ?? plan.id
  const blocked = current !== null && current !== undefined

  return (
    <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
      <div className="grid gap-3">
        {PLANS.map((item) => (
          blocked ? (
            <div key={item.id} className={`rounded-xl border p-4 ${item.id === highlight ? "border-primary bg-accent" : "bg-card"}`}>
              <span className="flex items-baseline justify-between gap-3">
                <span className="font-medium">{item.name}</span>
                <span className="font-serif text-2xl">{item.priceLabel}</span>
              </span>
              <span className="mt-2 block text-sm text-muted-foreground">{item.summary}</span>
            </div>
          ) : (
            <a key={item.id} href={`/billing?plan=${item.id}`} className={`rounded-xl border p-4 ${item.id === plan.id ? "border-primary bg-accent" : "bg-card"}`}>
              <span className="flex items-baseline justify-between gap-3">
                <span className="font-medium">{item.name}</span>
                <span className="font-serif text-2xl">{item.priceLabel}</span>
              </span>
              <span className="mt-2 block text-sm text-muted-foreground">{item.summary}</span>
            </a>
          )
        ))}
      </div>
      <section className="h-fit rounded-xl border bg-card p-5" aria-labelledby="checkout-heading">
        <h2 id="checkout-heading" className="font-serif text-2xl">{blocked ? "Your plan" : "Checkout"}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{blocked ? "This workspace already has a subscription." : modeLabel(mode)}</p>
        {blocked && current ? (
          <dl className="mt-5 grid gap-2 text-sm">
            <div className="flex justify-between gap-3"><dt>Plan</dt><dd className="font-medium">{planById(current.planId)?.name}</dd></div>
            <div className="flex justify-between gap-3"><dt>Status</dt><dd className="font-medium capitalize">{current.status === "past_due" ? "past due" : current.status}</dd></div>
            <div className="flex justify-between gap-3"><dt>Brand</dt><dd>1</dd></div>
            {current.periodEndLabel ? (
              <div className="flex justify-between gap-3"><dt>Current period ends</dt><dd className="font-medium">{current.periodEndLabel}</dd></div>
            ) : null}
            <div className="flex justify-between gap-3"><dt>Currency</dt><dd>INR</dd></div>
          </dl>
        ) : (
          <dl className="mt-5 grid gap-2 text-sm">
            <div className="flex justify-between gap-3"><dt>Plan</dt><dd className="font-medium">{plan.name}</dd></div>
            <div className="flex justify-between gap-3"><dt>Brand</dt><dd>1</dd></div>
            <div className="flex justify-between gap-3"><dt>Due today</dt><dd className="font-medium">{formatInrFromPaise(plan.amountPaise)}</dd></div>
            <div className="flex justify-between gap-3"><dt>Currency</dt><dd>INR</dd></div>
          </dl>
        )}
        {blocked && current ? <p className="mt-4 text-sm">{currentCopy(current)}</p> : null}
        {notice ? <p role="status" className="mt-4 text-sm">{notice}</p> : null}
        {blocked && current?.continueHref && mode.kind !== "unconfigured" ? (
          <Button asChild className="mt-5">
            <Link href={current.continueHref}>Continue to payment</Link>
          </Button>
        ) : null}
        {!blocked && signedIn && mode.kind !== "unconfigured" ? (
          <form action={action} className="mt-5">
            <input type="hidden" name="planId" value={plan.id} />
            <Button type="submit">Continue to payment</Button>
          </form>
        ) : null}
        {!blocked && signedIn && mode.kind === "unconfigured" ? (
          <p className="mt-5 text-sm">You can set up your workspace now. Payments are not open yet, so there is nothing to pay.</p>
        ) : null}
        {!blocked && !signedIn ? (
          <Button asChild className="mt-5">
            <Link href={`/sign-in?next=${encodeURIComponent(`/billing?plan=${plan.id}`)}`}>Sign in to pay</Link>
          </Button>
        ) : null}
        <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
          Paddle is the merchant of record and handles tax and receipts. Card details are entered in Paddle&apos;s checkout, not on this page. Sandbox and live use the same code; the Paddle client token decides which.
        </p>
      </section>
    </div>
  )
}
