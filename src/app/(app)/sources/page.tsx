import { connection } from "next/server"

import { CitationChanges } from "@/components/overview/citation-changes"
import { SourceDistribution } from "@/components/overview/source-distribution"
import { ReportEmptyState } from "@/components/report/report-empty-state"
import { SourceRankings } from "@/components/sources/source-rankings"
import { getVisibilityReport } from "@/features/reporting/queries"
import { defaultReportFilters } from "@/features/reporting/search-params"
import { devAuthSecret } from "@/server/auth/dev-session"
import { requireViewer } from "@/server/auth/session"

export default async function SourcesPage() {
  await connection()
  const identity = await requireViewer("/sources")
  const report = await getVisibilityReport(defaultReportFilters, identity)
  if (!report) return <ReportEmptyState signedIn={identity !== null} devSignInAvailable={devAuthSecret() !== null} />

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Sources and citations</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          See which public sources shape your AI visibility and how their influence is changing.
        </p>
      </div>
      <SourceDistribution sources={report.sources} />
      <SourceRankings citations={report.citations} />
      <CitationChanges citations={report.citations} />
    </div>
  )
}
