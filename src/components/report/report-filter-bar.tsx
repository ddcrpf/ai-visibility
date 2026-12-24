"use client"

import { useRouter } from "next/navigation"

import { ReportFilters } from "@/components/report/report-filters"
import { serializeReportFilters } from "@/features/reporting/search-params"
import type { ReportFilters as ReportFilterValues } from "@/features/reporting/types"

export function ReportFilterBar({ value, basePath = "/overview", lockScope = false, measuredLabels }: { value: ReportFilterValues; basePath?: string; lockScope?: boolean; measuredLabels?: string[] }) {
  const router = useRouter()

  return (
    <ReportFilters
      lockScope={lockScope}
      measuredLabels={measuredLabels}
      value={value}
      onApply={(filters) => router.push(`${basePath}?${serializeReportFilters(filters).toString()}`)}
    />
  )
}
