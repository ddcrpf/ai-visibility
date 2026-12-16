import type { Metadata } from "next"
import Link from "next/link"
import { connection } from "next/server"

import { startCheckout } from "./actions"
import { CheckoutPanel, currentPlanFromSubscription, noticeFor } from "@/components/billing/checkout-panel"
import { SiteHeader } from "@/components/marketing/site-frame"
import { Button } from "@/components/ui/button"
import { signOut } from "@/app/sign-out/actions"
import { getSessionIdentity } from "@/server/auth/session"
import { planById, type PlanId } from "@/server/billing/plans"
import { billingMode } from "@/server/billing/paddle"
import { latestSubscription, openSubscription } from "@/server/billing/subscriptions"
import { cancelledPlanCopy } from "@/server/billing/cancelled-plan-copy"
import { PROJECT_NAME } from "@/project"

export const metadata: Metadata = { title: `Checkout — ${PROJECT_NAME}` }

type BillingPageProps = { searchParams: Promise<{ plan?: string; error?: string; paid?: string }> }

export default async function BillingPage({ searchParams }: BillingPageProps) {
  await connection()
  const params = await searchParams
  const identity = await getSessionIdentity()
  const open = identity ? await openSubscription(identity.organizationId).catch(() => null) : null
  const latest = !open && identity ? await latestSubscription(identity.organizationId).catch(() => null) : open
  const current = open ? currentPlanFromSubscription(open) : null
  const selected: PlanId = current?.planId ?? planById(params.plan)?.id ?? "growth"
  const notice = params.paid === "1" ? noticeFor("paid") : noticeFor(params.error)

  return (
    <div className="min-h-svh bg-background">
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl px-4 py-10">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-serif text-4xl">{current ? "Your plan" : "Subscribe"}</h1>
            <p className="mt-2 max-w-xl text-sm text-muted-foreground">One brand, billed monthly in INR. The measurement workspace is the thing you are paying for.</p>
          </div>
          <div className="flex gap-2">
            <Button asChild variant="outline"><Link href="/overview">Back to the report</Link></Button>
            {identity ? (
              <form action={signOut}><Button type="submit" variant="ghost">Sign out</Button></form>
            ) : null}
          </div>
        </div>
        <CheckoutPanel
          selected={selected}
          mode={billingMode()}
          signedIn={identity !== null}
          action={startCheckout}
          notice={notice}
          current={current}
        />
        {latest?.status === "cancelled" && !current ? (
          <p className="mt-6 text-sm text-muted-foreground">
            {cancelledPlanCopy(latest.planId === "growth" ? "Growth" : "Starter", latest.currentPeriodEnd)} You can start a new checkout.
          </p>
        ) : null}
      </main>
    </div>
  )
}
