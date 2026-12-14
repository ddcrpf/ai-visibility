import { describe, expect, it } from "vitest"

import { parseReportFilters, serializeReportFilters } from "@/features/reporting/search-params"
import type { ReportFilters } from "@/features/reporting/types"

describe("report search parameters", () => {
  it("falls back when values are unknown", () => {
    const filters = parseReportFilters(new URLSearchParams("period=invalid&language=unknown"))

    expect(filters).toMatchObject({ period: "30d", market: "global", language: "english" })
    expect(filters.surfaces).toEqual(["chatgpt", "google-ai-overviews", "claude"])
  })

  it("round-trips supported values", () => {
    const initial: ReportFilters = {
      period: "90d",
      market: "india",
      language: "hindi",
      surfaces: ["chatgpt", "claude"],
    }

    expect(parseReportFilters(serializeReportFilters(initial))).toEqual(initial)
  })

  it("deduplicates surfaces into product display order", () => {
    const filters = parseReportFilters(
      new URLSearchParams("surfaces=claude,chatgpt,claude,google-ai-overviews"),
    )

    expect(filters.surfaces).toEqual(["chatgpt", "google-ai-overviews", "claude"])
  })

  it("falls back to the saved scope when any requested surface is malformed", () => {
    const filters = parseReportFilters(new URLSearchParams("surfaces=chatgpt,typo"))

    expect(filters.surfaces).toEqual(["chatgpt", "google-ai-overviews", "claude"])
  })
})
