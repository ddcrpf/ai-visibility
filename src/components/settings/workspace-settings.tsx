import Link from "next/link"
import { CreditCard, Users } from "lucide-react"

import { TrackingSchedule } from "@/components/settings/tracking-schedule"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { planStatusLabel, type WorkspaceSettings } from "@/server/settings/workspace-settings"
import { isOpenSubscription } from "@/server/billing/subscriptions"
import type { TrackingSaveError, TrackingState } from "@/server/tracking/schedule-settings"

type WorkspaceSettingsViewProps = {
  defaultTab: string
  settings: WorkspaceSettings | null
  preview: boolean
  tracking: TrackingState
  trackingNotice?: TrackingSaveError | "saved"
  trackingAction: (formData: FormData) => void | Promise<void>
}

const TABS = ["workspace", "tracked-scope", "members", "report", "tracking", "integrations", "billing"] as const

export function settingsTab(requested: string | undefined): string {
  return requested && (TABS as readonly string[]).includes(requested) ? requested : "workspace"
}

export function WorkspaceSettingsView({ defaultTab, settings, preview, tracking, trackingNotice, trackingAction }: WorkspaceSettingsViewProps) {
  const study = settings?.study ?? null
  const billing = planStatusLabel(settings?.subscription ?? null)
  const canCheckout = !isOpenSubscription(settings?.subscription ?? null)

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Settings & Billing</h1>
        <p className="mt-2 text-sm text-muted-foreground">Manage report scope, team access, and the INR subscription.</p>
        {preview ? (
          <p role="status" className="mt-2 text-sm text-muted-foreground">
            This is a signed-out preview, not a customer workspace. Sign in to see your own workspace, plan and report scope.
          </p>
        ) : null}
      </div>
      <Tabs defaultValue={defaultTab}>
        <TabsList className="max-w-full justify-start overflow-x-auto" aria-label="Settings sections">
          <TabsTrigger value="workspace">Workspace</TabsTrigger>
          <TabsTrigger value="tracked-scope">Tracked scope</TabsTrigger>
          <TabsTrigger value="members">Members</TabsTrigger>
          <TabsTrigger value="report">Report</TabsTrigger>
          <TabsTrigger value="tracking">Tracking</TabsTrigger>
          <TabsTrigger value="integrations">Integrations</TabsTrigger>
          <TabsTrigger value="billing">Billing</TabsTrigger>
        </TabsList>
        <TabsContent value="workspace">
          <Card>
            <CardHeader>
              <CardTitle>{preview ? "Sample preview" : settings?.workspaceName ?? "Workspace"}</CardTitle>
              <CardDescription>
                {preview
                  ? "No customer workspace is loaded in this preview."
                  : "The workspace created at sign-up. One workspace measures one brand."}
              </CardDescription>
              <CardAction><Badge variant="secondary">{preview ? "Preview" : billing.plan}</Badge></CardAction>
            </CardHeader>
          </Card>
        </TabsContent>
        <TabsContent value="tracked-scope">
          <Card>
            <CardHeader>
              <CardTitle>Tracked scope</CardTitle>
              <CardDescription>
                {study
                  ? `The latest report for ${study.brandName}.`
                  : preview
                    ? "No live report is connected in this preview."
                    : "No report has been run in this workspace yet."}
              </CardDescription>
              {study ? <CardAction><Badge variant="secondary">{study.questionCount} {study.questionCount === 1 ? "question" : "questions"}</Badge></CardAction> : null}
            </CardHeader>
            <CardContent>
              {study ? <ScopeGrid study={study} /> : <EmptyScope preview={preview} />}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="members">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Users className="size-4" />Members</CardTitle>
              <CardDescription>
                {preview
                  ? "Sign in to see who is in the workspace."
                  : settings
                    ? `${settings.memberCount} ${settings.memberCount === 1 ? "member" : "members"}. Inviting a teammate is not available yet.`
                    : "Member list could not be loaded."}
              </CardDescription>
            </CardHeader>
          </Card>
        </TabsContent>
        <TabsContent value="report">
          <Card>
            <CardHeader>
              <CardTitle>Report configuration</CardTitle>
              <CardDescription>
                {study
                  ? "This is the scope of the latest report. Starting a new report is how you change it; that begins a new comparison baseline."
                  : preview
                    ? "Sign in and start a report to see what you measure."
                    : "Start a report to choose the brand, competitors, cities and questions this workspace will measure."}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              {study ? <ScopeGrid study={study} detailed /> : <EmptyScope preview={preview} />}
              {!preview ? (
                <Button asChild variant={study ? "outline" : "default"}>
                  <Link href="/onboarding">{study ? "Start a new report" : "Start a report"}</Link>
                </Button>
              ) : (
                <Button asChild variant="outline"><Link href="/sign-in?next=/onboarding">Sign in to start a report</Link></Button>
              )}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="tracking">
          <Card>
            <CardHeader>
              <CardTitle>Recurring tracking</CardTitle>
              <CardDescription>Re-run your latest report on a schedule to see how visibility changes.</CardDescription>
            </CardHeader>
            <CardContent>
              <TrackingSchedule action={trackingAction} notice={trackingNotice} state={tracking} />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="integrations">
          <Card>
            <CardHeader>
              <CardTitle>Marketing integrations</CardTitle>
              <CardDescription>Search Console and GA4 connections are not available yet. They are not required for a measurement report.</CardDescription>
            </CardHeader>
          </Card>
        </TabsContent>
        <TabsContent value="billing">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><CreditCard className="size-4" />INR subscription</CardTitle>
              <CardDescription>
                {preview
                  ? "Sign in to see your plan or subscribe. Starter is ₹1,000 and Growth is ₹2,000 per brand per month, billed through Paddle."
                  : `${billing.plan}. ${billing.status} Starter is ₹1,000 and Growth is ₹2,000 per brand per month, billed through Paddle.`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild>
                <Link href={preview ? "/sign-in?next=/billing" : "/billing"}>
                  {preview ? "Sign in to manage billing" : canCheckout ? "Open checkout" : "View plan"}
                </Link>
              </Button>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}

function ScopeGrid({ study, detailed = false }: { study: NonNullable<WorkspaceSettings["study"]>; detailed?: boolean }) {
  const surfaces = study.surfaces.map((surface) => surface.label).join(", ") || "None recorded"
  return (
    <div className={`grid gap-4 ${detailed ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
      <ScopeValue label="Brand" value={study.brandName} />
      <ScopeValue label="Market" value={study.market} />
      <ScopeValue label="Language" value={study.language} />
      <ScopeValue label="AI surfaces" value={surfaces} />
      {study.cities.length > 0 ? <ScopeValue label="Cities" value={study.cities.join(", ")} /> : null}
      {detailed && study.brandAliases.length > 0 ? <ScopeValue label="Other names" value={study.brandAliases.join(", ")} /> : null}
      {detailed ? <ScopeValue label="Competitors" value={study.competitors.length > 0 ? study.competitors.join(", ") : "None recorded"} /> : null}
      {detailed ? <ScopeValue label="Questions" value={String(study.questionCount)} /> : null}
      {detailed && study.intents.length > 0 ? <ScopeValue label="Buyer intents" value={study.intents.join(", ")} /> : null}
      {detailed ? <ScopeValue label="Product scope" value="The report measures the brand as a whole. Individual product tracking is not available yet." /> : null}
    </div>
  )
}

function EmptyScope({ preview }: { preview: boolean }) {
  return (
    <p className="text-sm text-muted-foreground">
      {preview
        ? "Sign in and start a report to see the brand, market and surfaces this workspace measures."
        : "Nothing to show until a report has been started. Use New report to set the brand, competitors, cities and questions."}
    </p>
  )
}

function ScopeValue({ label, value }: { label: string; value: string }) {
  return <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 font-medium">{value}</p></div>
}
