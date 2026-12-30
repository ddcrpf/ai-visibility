import { connection } from "next/server"

import { FixesCard } from "@/components/overview/fixes-card"
import { RecommendationStatus } from "@/components/overview/recommendation-status"
import { CityBreakdown } from "@/components/overview/city-breakdown"
import { CompetitorTable } from "@/components/overview/competitor-table"
import { CoverageChart } from "@/components/overview/coverage-chart"
import { CitationChanges } from "@/components/overview/citation-changes"
import { IntentOutcomes } from "@/components/overview/intent-outcomes"
import { MetricStrip } from "@/components/overview/metric-strip"
import { PositioningCard } from "@/components/overview/positioning-card"
import { SourceDistribution } from "@/components/overview/source-distribution"
import { SurfaceBreakdown } from "@/components/overview/surface-breakdown"
import { VisibilitySummary } from "@/components/overview/visibility-summary"
import { VisibilityQuadrant } from "@/components/overview/visibility-quadrant"
import { WinLossCard } from "@/components/overview/win-loss-card"
import { ReportEmptyState } from "@/components/report/report-empty-state"
import { ReportFilterBar } from "@/components/report/report-filter-bar"
import { measurementFixes } from "@/features/reporting/fixes"
import { getVisibilityReport } from "@/features/reporting/queries"
import { parseReportFilters, scopedFilters } from "@/features/reporting/search-params"
import { devAuthSecret } from "@/server/auth/dev-session"
import { requireViewer } from "@/server/auth/session"

type OverviewPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function OverviewPage({ searchParams }: OverviewPageProps) {
  const filters = parseReportFilters(toUrlSearchParams(await searchParams))
  await connection()
  const identity = await requireViewer("/overview")
  const report = await getVisibilityReport(filters, identity)
  if (!report) return <ReportEmptyState signedIn={identity !== null} devSignInAvailable={devAuthSecret() !== null} />

  return (
    <div className="space-y-5">
      {report.sample && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          This is a sample report, not a measurement of a real brand.
        </p>
      )}
      <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-end">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">AI visibility overview</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Whether assistants recommend your brand, not just name it, and how that compares on named coverage.
          </p>
        </div>
        <ReportFilterBar lockScope={report.scopeLocked} measuredLabels={report.surfaces.map((surface) => surface.fake ? `${surface.label} · fake` : surface.label)} value={scopedFilters(filters, report)} />
      </div>
      <VisibilitySummary report={report} />
      <RecommendationStatus surfaces={report.surfaces} />
      <FixesCard fixes={measurementFixes(report)} report={report} />
      <MetricStrip report={report} />
      <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <CoverageChart report={report} />
        <SurfaceBreakdown surfaces={report.surfaces} />
      </div>
      <CityBreakdown cities={report.cities} />
      <div className="grid gap-5 xl:grid-cols-2">
        <WinLossCard intents={report.intents} />
        <PositioningCard positioning={report.positioning} />
      </div>
      <CompetitorTable report={report} />
      {report.outcomes.length > 0 ? (
        <div className="grid gap-5 xl:grid-cols-2">
          <VisibilityQuadrant competitors={report.competitors} />
          <IntentOutcomes outcomes={report.outcomes} />
        </div>
      ) : (
        <VisibilityQuadrant competitors={report.competitors} />
      )}
      <div className="grid gap-5 xl:grid-cols-2">
        <CitationChanges citations={report.citations} />
        <SourceDistribution sources={report.sources} />
      </div>
    </div>
  )
}

function toUrlSearchParams(values: Record<string, string | string[] | undefined>) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(values)) {
    if (typeof value === "string") params.set(key, value)
    if (Array.isArray(value)) value.forEach((item) => params.append(key, item))
  }
  return params
}
