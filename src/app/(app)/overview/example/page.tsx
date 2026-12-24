import { connection } from "next/server"

import { VeloraOverview } from "@/components/overview/velora/velora-overview"
import { ReportEmptyState } from "@/components/report/report-empty-state"
import { ReportFilterBar } from "@/components/report/report-filter-bar"
import { getVisibilityReport } from "@/features/reporting/queries"
import { parseReportFilters, scopedFilters } from "@/features/reporting/search-params"
import { devAuthSecret } from "@/server/auth/dev-session"
import { requireViewer } from "@/server/auth/session"

type ExampleStudyPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function ExampleStudyPage({ searchParams }: ExampleStudyPageProps) {
  const filters = parseReportFilters(toUrlSearchParams(await searchParams))
  await connection()
  const identity = await requireViewer("/overview/example")
  const report = await getVisibilityReport(filters, identity)
  if (!report) return <ReportEmptyState signedIn={identity !== null} devSignInAvailable={devAuthSecret() !== null} />

  return <VeloraOverview filters={<ReportFilterBar basePath="/overview/example" lockScope={report.scopeLocked} measuredLabels={report.surfaces.map((surface) => surface.label)} value={scopedFilters(filters, report)} />} report={report} />
}

function toUrlSearchParams(values: Record<string, string | string[] | undefined>) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(values)) {
    if (typeof value === "string") params.set(key, value)
    if (Array.isArray(value)) value.forEach((item) => params.append(key, item))
  }
  return params
}
