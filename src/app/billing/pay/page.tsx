import type { Metadata } from "next"
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { connection } from "next/server"

import { confirmSimulatedPayment } from "@/app/billing/actions"
import { PaddleCheckout } from "@/components/billing/paddle-checkout"
import { SiteHeader } from "@/components/marketing/site-frame"
import { Button } from "@/components/ui/button"
import { getSessionIdentity } from "@/server/auth/session"
import { formatInrFromPaise, planById } from "@/server/billing/plans"
import { billingMode } from "@/server/billing/paddle"
import { readSubscriptionForOrg } from "@/server/billing/subscriptions"
import { PROJECT_NAME } from "@/project"

export const metadata: Metadata = { title: `Pay — ${PROJECT_NAME}` }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type PayPageProps = { searchParams: Promise<{ subscription?: string }> }

export default async function PayPage({ searchParams }: PayPageProps) {
  await connection()
  const identity = await getSessionIdentity()
  if (!identity) redirect("/sign-in?next=/billing")
  const { subscription } = await searchParams
  if (!subscription || !UUID.test(subscription)) notFound()
  const row = await readSubscriptionForOrg(subscription, identity.organizationId)
  if (!row) notFound()
  const plan = planById(row.planId)
  const mode = billingMode()

  return (
    <div className="min-h-svh bg-background">
      <SiteHeader />
      <main className="mx-auto w-full max-w-lg px-4 py-12">
        <h1 className="font-serif text-4xl">Pay {formatInrFromPaise(row.amountPaise)}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{plan?.name} for one brand, billed monthly in INR.</p>
        {row.status === "active" ? <p className="mt-6 text-sm">This payment is already recorded. Your workspace is active.</p> : null}
        {row.status === "pending" && row.provider === "development-simulator" && mode.kind === "simulator" ? (
          <form action={confirmSimulatedPayment} className="mt-6 grid gap-3 rounded-xl border bg-card p-5">
            <input type="hidden" name="subscriptionId" value={row.id} />
            <p className="text-sm leading-relaxed">Development only. This records an active subscription and does not charge a card. Set the PADDLE_* variables to open the Paddle sandbox checkout instead.</p>
            <Button type="submit">Record test payment</Button>
          </form>
        ) : null}
        {row.status === "pending" && row.provider === "paddle" && mode.kind === "paddle" ? (
          <div className="mt-6 rounded-xl border bg-card p-5">
            <PaddleCheckout
              environment={mode.environment}
              clientToken={mode.clientToken}
              priceId={mode.prices[row.planId]}
              subscriptionId={row.id}
              workspaceId={row.organizationId}
            />
          </div>
        ) : null}
        {row.status === "past_due" ? <p className="mt-6 text-sm">The last payment failed. Update the payment method from the Paddle receipt email.</p> : null}
        <Button asChild variant="outline" className="mt-6">
          <Link href="/billing">Back to plans</Link>
        </Button>
      </main>
    </div>
  )
}
