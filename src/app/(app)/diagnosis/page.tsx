import { connection } from "next/server"

import { FixesCard } from "@/components/overview/fixes-card"
import { IntentOutcomes } from "@/components/overview/intent-outcomes"
import { ReportEmptyState } from "@/components/report/report-empty-state"
import { Badge } from "@/components/ui/badge"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { measurementFixes } from "@/features/reporting/fixes"
import { getVisibilityReport } from "@/features/reporting/queries"
import { defaultReportFilters } from "@/features/reporting/search-params"
import { devAuthSecret } from "@/server/auth/dev-session"
import { requireViewer } from "@/server/auth/session"

export default async function DiagnosisPage() {
  await connection()
  const identity = await requireViewer("/diagnosis")
  const report = await getVisibilityReport(defaultReportFilters, identity)
  if (!report) return <ReportEmptyState signedIn={identity !== null} devSignInAvailable={devAuthSecret() !== null} />
  const primaryWeakness = report.outcomes.find((outcome) => outcome.status === "weak")

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Where visibility breaks down</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Understand the customer outcomes behind your score, with summarized evidence for each finding.
          </p>
        </div>
        <Badge variant="secondary">Changes to test</Badge>
      </div>
      {primaryWeakness && (
        <Card className="border-l-4 border-l-red-500">
          <CardHeader>
            <CardTitle>Primary weakness</CardTitle>
            <CardDescription>{primaryWeakness.label}</CardDescription>
            <CardAction><Badge className="bg-red-50 text-red-700" variant="secondary">{primaryWeakness.coverage}% coverage</Badge></CardAction>
          </CardHeader>
          <CardContent>
            <p className="font-medium">{primaryWeakness.summary}</p>
            <p className="mt-2 text-sm text-muted-foreground">{primaryWeakness.interpretation}</p>
          </CardContent>
        </Card>
      )}
      <FixesCard fixes={measurementFixes(report)} report={report} />
      <IntentOutcomes outcomes={report.outcomes} />
    </div>
  )
}
