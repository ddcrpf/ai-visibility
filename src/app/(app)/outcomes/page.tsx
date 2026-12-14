import { connection } from "next/server"

import { IntegrationState } from "@/components/outcomes/integration-state"
import { IntentOutcomes } from "@/components/overview/intent-outcomes"
import { ReportEmptyState } from "@/components/report/report-empty-state"
import { getVisibilityReport } from "@/features/reporting/queries"
import { defaultReportFilters } from "@/features/reporting/search-params"
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { devAuthSecret } from "@/server/auth/dev-session"
import { requireViewer } from "@/server/auth/session"

export default async function OutcomesPage() {
  await connection()
  const identity = await requireViewer("/outcomes")
  const report = await getVisibilityReport(defaultReportFilters, identity)
  if (!report) return <ReportEmptyState signedIn={identity !== null} devSignInAvailable={devAuthSecret() !== null} />

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Outcomes</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          Connect visibility signals to referral and search movement without overstating attribution.
        </p>
      </div>
      <IntegrationState ga4="not-connected" searchConsole="not-connected" />
      <Card className="border-dashed">
        <CardHeader>
          <CardTitle>No verified AI referral data yet</CardTitle>
          <CardDescription>Connect GA4 or Search Console to compare visibility movement with observed referral and search activity.</CardDescription>
        </CardHeader>
      </Card>
      <IntentOutcomes outcomes={report.outcomes} />
    </div>
  )
}
