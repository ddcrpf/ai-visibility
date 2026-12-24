import { describe, expect, it } from "vitest"

import { defaultReportFilters } from "@/features/reporting/search-params"
import { projectSnapshot } from "@/features/reporting/snapshot-projection"
import type { ReportSnapshotPayload, TargetMetrics } from "@/server/measurement/analysis/scoring"

const metric = (numerator: number, denominator: number) => ({
  numerator,
  denominator,
  value: denominator === 0 ? null : numerator / denominator,
})

function target(key: string, overrides: Partial<TargetMetrics> = {}): TargetMetrics {
  return {
    targetKey: key,
    status: "published",
    planned: 10,
    observed: 10,
    failed: 0,
    brandInclusion: metric(6, 10),
    competitorInclusion: { c1: metric(2, 10), c2: metric(1, 10) },
    citationPresence: metric(5, 10),
    shareOfVoice: metric(3, 10),
    topDomains: [{ domain: "g2.com", count: 4 }],
    ...overrides,
  }
}

function payload(overrides: Partial<ReportSnapshotPayload> = {}): ReportSnapshotPayload {
  return {
    scoringVersion: "scoring-v1",
    extractionVersion: "entities-v1",
    label: "API-backed estimate",
    runId: "run-1",
    runStatus: "completed",
    studyVersionId: "sv-1",
    comparabilityKey: "k".repeat(64),
    brand: "Acme",
    market: "global",
    language: "english",
    generatedAt: "2026-11-01T10:00:00.000Z",
    questionCount: 10,
    targets: [target("openai-web-search"), target("anthropic-web-search", { brandInclusion: metric(2, 10) })],
    overall: { brandInclusion: metric(8, 20), includedTargets: ["openai-web-search", "anthropic-web-search"] },
    evidence: [],
    ...overrides,
  }
}

const names = { c1: "Globex", c2: "Initech" }

describe("projectSnapshot", () => {
  it("labels surfaces as API-backed estimates and shows only measured assistants", () => {
    const report = projectSnapshot(payload(), defaultReportFilters, names)
    const byId = Object.fromEntries(report.surfaces.map((surface) => [surface.id, surface]))

    expect(byId["openai-web-search"]).toMatchObject({ label: "OpenAI API (web search) · estimate", availability: "available" })
    expect(byId["anthropic-web-search"]).toMatchObject({ label: "Anthropic API (web search) · estimate", availability: "available" })
    expect(byId["google-ai-overviews"]).toBeUndefined()
    expect(report.score).toBeNull()
    expect(report.namedScore).toBe(40)
    expect(report.kind).toBe("rapid")
    expect(report.takeaway).toContain("Recommended: not measured yet")
    expect(report.takeaway).not.toMatch(/named in \d+%/)
    expect(report.explanation).toContain("Measured: OpenAI API (web search) · estimate, Anthropic API (web search) · estimate.")
    expect(report.explanation).not.toContain("web-search")
  })

  it("never scores a failed target as zero", () => {
    const report = projectSnapshot(
      payload({
        runStatus: "partial",
        targets: [
          target("openai-web-search"),
          target("anthropic-web-search", { status: "failed", observed: 0, failed: 10, brandInclusion: metric(0, 0) }),
        ],
        overall: { brandInclusion: metric(6, 10), includedTargets: ["openai-web-search"] },
      }),
      defaultReportFilters,
      names,
    )
    const claude = report.surfaces.find((surface) => surface.id === "anthropic-web-search")

    expect(claude).toMatchObject({ score: null, availability: "unavailable" })
    expect(claude?.explanation).toContain("failed")
    expect(report.explanation).toMatch(/partial/i)
    expect(report.explanation).toContain("Not scored: Anthropic API (web search) · estimate (planned but failed).")
    expect(report.explanation).not.toContain("web-search")
    expect(report.takeaway).toMatch(/partial/i)
  })

  it("explains insufficient coverage and hides its metric values", () => {
    const report = projectSnapshot(
      payload({
        targets: [
          target("openai-web-search"),
          target("anthropic-web-search", { status: "insufficient-coverage", planned: 10, observed: 4 }),
        ],
        overall: { brandInclusion: metric(6, 10), includedTargets: ["openai-web-search"] },
      }),
      defaultReportFilters,
      names,
    )
    const claude = report.surfaces.find((surface) => surface.id === "anthropic-web-search")

    expect(claude?.score).toBeNull()
    expect(claude?.explanation).toBe("Planned but not published: not enough successful answers (observed 4 of 10)")
    expect(report.namedScore).toBe(60)
    expect(report.score).toBeNull()
  })

  it("does not fabricate position, framing, sentiment, changes or trend", () => {
    const report = projectSnapshot(payload(), defaultReportFilters, names)

    expect(report.metrics.averagePosition).toBeNull()
    expect(report.metrics.positionChange).toBeNull()
    expect(report.metrics.mentionChange).toBeNull()
    expect(report.metrics.shareOfVoiceChange).toBeNull()
    expect(report.scoreChange).toBeNull()
    expect(report.trend).toEqual([])
    expect(report.surfaces.every((surface) => surface.scoreChange === null)).toBe(true)
    expect(report.competitors.every((c) => c.positiveFraming === null && c.sentiment === null)).toBe(true)
    expect(report.citations.every((c) => c.change === null)).toBe(true)
    expect(report.outcomes).toEqual([])
  })

  it("ranks the brand by pooled named coverage, not the need-weighted named index", () => {
    const report = projectSnapshot(payload({
      brand: "Northstar",
      targets: [target("openai-web-search", {
        planned: 24, observed: 24,
        brandInclusion: metric(20, 24),
        competitorInclusion: { c1: metric(18, 24) },
        brandIndex: {
          named: { value: 0.5, range: { low: 0.4, high: 0.6 }, decided: 24, undecided: 0, ifUndecidedHigh: 0.5, ifUndecidedLow: 0.5, missing: [], byCity: [], byNeed: [{ need: "need", value: 0.5, decided: 24, undecided: 0, sum: 12 }] },
          recommended: { value: 0.25, range: { low: 0.15, high: 0.35 }, decided: 24, undecided: 0, ifUndecidedHigh: 0.25, ifUndecidedLow: 0.25, missing: [], byCity: [], byNeed: [{ need: "need", value: 0.25, decided: 24, undecided: 0, sum: 6 }] },
        },
      })],
      overall: { brandInclusion: metric(20, 24), includedTargets: ["openai-web-search"] },
    }), defaultReportFilters, { c1: "Harbor" })

    expect(report.namedScore).toBe(83)
    expect(report.competitors.map((competitor) => [competitor.rank, competitor.brand, competitor.coverage])).toEqual([
      [1, "Northstar", 83],
      [2, "Harbor", 75],
    ])
  })

  it("ranks the brand and rivals by the same equal-city estimator", () => {
    const city = (id: string, brand: [number, number], rival: [number, number]) => ({
      city: id, observed: brand[1], brandInclusion: metric(...brand), competitorInclusion: { c1: metric(...rival) },
      citationPresence: metric(0, brand[1]), shareOfVoice: metric(0, 1), topDomains: [],
    })
    const report = projectSnapshot(payload({
      cities: [city("delhi", [1, 1], [0, 1]), city("mumbai", [0, 3], [3, 3])],
      overall: { brandInclusion: metric(1, 4), includedTargets: ["openai-web-search"], cityMean: 0.5 },
    }), defaultReportFilters, names)

    expect(report.score).toBeNull()
    expect(report.namedScore).toBe(50)
    expect(report.rivalMeasureLabel).toBe("Named")
    const byBrand = Object.fromEntries(report.competitors.map((c) => [c.brand, c.coverage]))
    expect(byBrand).toMatchObject({ Acme: 50, Globex: 50 })
  })

  it("builds ranked competitors from published targets only", () => {
    const report = projectSnapshot(payload(), defaultReportFilters, names)

    expect(report.competitors.map((c) => [c.rank, c.brand, c.coverage, c.isCurrentBrand])).toEqual([
      [1, "Acme", 40, true],
      [2, "Globex", 20, false],
      [3, "Initech", 10, false],
    ])
    expect(report.rivalMeasureLabel).toBe("Named")
    expect(report.competitors[0].shareOfVoice).toBe(30)
    expect(report.competitors[1].shareOfVoice).toBeNull()
    expect(report.metrics.mentions).toBe(8)
  })

  it("lists cited domains as a single bucket", () => {
    const report = projectSnapshot(payload(), defaultReportFilters, names)

    expect(report.citations[0]).toMatchObject({ title: "g2.com", url: "https://g2.com", count: 8, change: null, category: "top" })
    expect(report.sources).toEqual([{ label: "Cited domains", count: 8, share: 100, domains: ["g2.com"] }])
  })

  it("shows the assistants that were measured, not the default filter list", () => {
    const report = projectSnapshot(payload(), { ...defaultReportFilters, surfaces: ["claude"] }, names)

    expect(report.surfaces.map((surface) => surface.id)).toEqual(["openai-web-search", "anthropic-web-search"])
  })

  it("yields a null score when nothing is published", () => {
    const report = projectSnapshot(
      payload({ overall: { brandInclusion: metric(0, 0), includedTargets: [] } }),
      defaultReportFilters,
      names,
    )

    expect(report.score).toBeNull()
  })

  it("takes market and language from the payload, not the filters", () => {
    const report = projectSnapshot(payload({ market: "IN", language: "hi" }), { ...defaultReportFilters, market: "germany", language: "german" }, names)

    expect(report.scope).toMatchObject({ market: "india", language: "hindi" })
    expect(report.scopeLocked).toBe(true)
  })

  it("falls back to global/english and shows the raw code for unknown values", () => {
    const report = projectSnapshot(payload({ market: "BR", language: "pt" }), defaultReportFilters, names)

    expect(report.scope).toMatchObject({ market: "global", language: "english" })
    expect(report.explanation).toContain('"BR"')
    expect(report.explanation).toContain('"pt"')
  })

  it("maps GB to the United Kingdom", () => {
    expect(projectSnapshot(payload({ market: "GB", language: "en" }), defaultReportFilters, names).scope.market).toBe("united-kingdom")
  })

  it("leaves brand coverage and mentions null when nothing is published", () => {
    const report = projectSnapshot(
      payload({ targets: [], overall: { brandInclusion: metric(0, 0), includedTargets: [] } }),
      defaultReportFilters,
      names,
    )

    expect(report.score).toBeNull()
    expect(report.metrics.mentions).toBeNull()
    expect(report.competitors[0]).toMatchObject({ isCurrentBrand: true, coverage: null, mentions: null })
  })
})

describe("intent and positioning projection", () => {
  it("leaves both undefined for snapshots from before positioning-v1", () => {
    const report = projectSnapshot(payload(), defaultReportFilters, names)
    expect(report.intents).toBeUndefined()
    expect(report.positioning).toBeUndefined()
  })

  it("drops non-web source links and names surfaces without API labels", () => {
    const report = projectSnapshot(payload({
      positioningVersion: "positioning-v1",
      intents: [],
      positioning: [{
        taskId: "t1", targetKey: "openai-web-search", questionId: "q", question: "Is Acme safe?", probe: "brand", aspects: [],
        quotes: [{ text: "Acme is safe to use.", links: ["https://www.example.com/a", "ftp://example.com/b"] }],
      }],
    }), defaultReportFilters, names)
    expect(report.intents).toEqual([])
    expect(report.positioning?.groups).toEqual([{
      id: "all", name: null,
      answers: [{
        id: "t1", question: "Is Acme safe?", surface: "OpenAI API (web search) · estimate", verdict: null,
        quotes: [{ text: "Acme is safe to use.", sources: [{ title: "example.com", domain: "example.com", url: "https://www.example.com/a" }] }],
      }],
    }])
  })
})
