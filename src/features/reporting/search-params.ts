import type { ReportFilters, SurfaceId } from "./types"

const periods = ["30d", "90d", "all"] as const
const markets = ["global", "india", "united-states", "germany", "united-kingdom"] as const
const languages = ["english", "hindi", "german", "spanish"] as const
export const surfaceOrder: SurfaceId[] = ["chatgpt", "google-ai-overviews", "claude"]

export const defaultReportFilters: ReportFilters = {
  period: "30d",
  market: "global",
  language: "english",
  surfaces: [...surfaceOrder],
}

function allowlisted<T extends string>(value: string | null, options: readonly T[], fallback: T): T {
  return value && options.includes(value as T) ? (value as T) : fallback
}

export function parseReportFilters(params: URLSearchParams): ReportFilters {
  const surfaceParam = params.get("surfaces")
  const requestedSurfaces = surfaceParam?.split(",").filter(Boolean) ?? []
  const hasInvalidSurface = requestedSurfaces.some(
    (surface) => !surfaceOrder.includes(surface as SurfaceId),
  )
  const surfaces = surfaceParam && !hasInvalidSurface
    ? surfaceOrder.filter((surface) => requestedSurfaces.includes(surface))
    : [...defaultReportFilters.surfaces]

  return {
    period: allowlisted(params.get("period"), periods, defaultReportFilters.period),
    market: allowlisted(params.get("market"), markets, defaultReportFilters.market),
    language: allowlisted(params.get("language"), languages, defaultReportFilters.language),
    surfaces: surfaces.length > 0 ? surfaces : [...defaultReportFilters.surfaces],
  }
}

export function serializeReportFilters(filters: ReportFilters): URLSearchParams {
  const params = new URLSearchParams()
  params.set("period", allowlisted(filters.period, periods, defaultReportFilters.period))
  params.set("market", allowlisted(filters.market, markets, defaultReportFilters.market))
  params.set("language", allowlisted(filters.language, languages, defaultReportFilters.language))
  const surfaces = surfaceOrder.filter((surface) => filters.surfaces.includes(surface))
  params.set("surfaces", (surfaces.length > 0 ? surfaces : defaultReportFilters.surfaces).join(","))
  return params
}

/** For reports whose market and language are fixed by the study, shows those values instead of the URL's. */
export function scopedFilters(filters: ReportFilters, report: { scope: ReportFilters; scopeLocked?: boolean }): ReportFilters {
  if (!report.scopeLocked) return filters
  return { ...filters, market: report.scope.market, language: report.scope.language }
}
