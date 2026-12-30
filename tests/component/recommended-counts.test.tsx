import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { CityBreakdown } from "@/components/overview/city-breakdown"
import { RecommendationStatus } from "@/components/overview/recommendation-status"
import { SurfaceBreakdown } from "@/components/overview/surface-breakdown"
import { VisibilitySummary } from "@/components/overview/visibility-summary"
import { defaultReportFilters } from "@/features/reporting/search-params"
import { projectSnapshot } from "@/features/reporting/snapshot-projection"
import type { IndexEstimate } from "@/server/measurement/analysis/need-index"
import type { ReportSnapshotPayload, TargetMetrics } from "@/server/measurement/analysis/scoring"

const metric = (numerator: number, denominator: number) => ({
  numerator, denominator, value: denominator === 0 ? null : numerator / denominator,
})

function index(value: number | null, decided: number, sum: number, undecided = 0): IndexEstimate {
  return {
    value,
    range: value === null ? null : { low: Math.max(0, value - 0.1), high: Math.min(1, value + 0.1) },
    decided,
    undecided,
    ifUndecidedHigh: value,
    ifUndecidedLow: value,
    missing: value === null ? ["mumbai/need"] : [],
    byCity: [],
    byNeed: [{ need: "need", value, decided, undecided, sum }],
  }
}

function target(key: string, overrides: Partial<TargetMetrics> = {}): TargetMetrics {
  return {
    targetKey: key, status: "published", planned: 24, observed: 24, failed: 0,
    brandInclusion: metric(6, 12), competitorInclusion: { c1: metric(3, 12) },
    citationPresence: metric(5, 12), shareOfVoice: metric(3, 12), topDomains: [],
    ...overrides,
  }
}

function payload(overrides: Partial<ReportSnapshotPayload> = {}): ReportSnapshotPayload {
  return {
    scoringVersion: "scoring-v1", extractionVersion: "entities-v2", label: "API-backed estimate",
    runId: "run-1", runStatus: "completed", studyVersionId: "sv-1", comparabilityKey: "k".repeat(64),
    brand: "Northstar", market: "IN", language: "en", generatedAt: "2026-11-01T10:00:00.000Z",
    questionCount: 4, targets: [target("openai-web-search")],
    overall: { brandInclusion: metric(6, 12), includedTargets: ["openai-web-search"] },
    evidence: [], ...overrides,
  }
}

function renderReport(snapshot: ReportSnapshotPayload) {
  const report = projectSnapshot(snapshot, defaultReportFilters, { c1: "Harbor" })
  render(
    <>
      <VisibilitySummary report={report} />
      <RecommendationStatus surfaces={report.surfaces} />
      <SurfaceBreakdown surfaces={report.surfaces} />
      <CityBreakdown cities={report.cities} />
    </>,
  )
  return report
}

function recommendedInTwelveNeverAppears() {
  expect(screen.queryByText(/Recommended in 12(?! of)/)).not.toBeInTheDocument()
  expect(screen.queryByText(/Recommended 12 labelled/)).not.toBeInTheDocument()
  expect(screen.queryByText(/Recommended 12 decided/)).not.toBeInTheDocument()
}

describe("recommended counts a person sees", () => {
  it("says 0 of 12 when nothing was recommended", () => {
    renderReport(payload({
      targets: [target("openai-web-search", {
        brandInclusion: metric(4, 12),
        brandIndex: { named: index(0.3, 12, 4), recommended: index(0, 12, 0) },
        brandRecommended: metric(0, 12),
      })],
      overall: { brandInclusion: metric(4, 12), includedTargets: ["openai-web-search"] },
      cities: [{
        city: "mumbai", observed: 12, brandInclusion: metric(4, 12), competitorInclusion: { c1: metric(3, 12) },
        brandRecommended: metric(0, 12), citationPresence: metric(1, 12), shareOfVoice: metric(1, 2), topDomains: [],
      }],
    }))

    expect(screen.getAllByText(/Recommended in 0 of 12 answers/).length).toBeGreaterThan(0)
    recommendedInTwelveNeverAppears()
    expect(screen.queryByText(/index/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/decided labelled/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/\(secondary\)/)).not.toBeInTheDocument()
  })

  it("uses the real 3 of 12 count when the weighted score is 0.5", () => {
    renderReport(payload({
      targets: [target("openai-web-search", {
        brandInclusion: metric(6, 12),
        brandIndex: { named: index(0.5, 12, 6), recommended: index(0.5, 12, 3) },
        brandRecommended: metric(3, 12),
      })],
    }))

    expect(screen.getAllByText(/Recommended in 3 of 12 answers/).length).toBeGreaterThan(0)
    expect(screen.queryByText(/Recommended in 6 of 12/)).not.toBeInTheDocument()
  })

  it("says 0 of 24 and still shows the score once there are 20 decided answers", () => {
    renderReport(payload({
      targets: [target("openai-web-search", {
        planned: 24, observed: 24,
        brandInclusion: metric(8, 24),
        brandIndex: { named: index(0.3, 24, 8), recommended: index(0, 24, 0) },
        brandRecommended: metric(0, 24),
      })],
      overall: { brandInclusion: metric(8, 24), includedTargets: ["openai-web-search"] },
    }))

    expect(screen.getAllByText(/Recommended in 0 of 24 answers/).length).toBeGreaterThan(0)
    expect(screen.getByText("0")).toBeVisible()
    expect(screen.getAllByText(/weights each need equally/i).length).toBeGreaterThan(0)
    expect(screen.queryByText(/Recommended in 24(?! of)/)).not.toBeInTheDocument()
  })

  it("does not turn a missing score into 0 when some questions have no decided answer", () => {
    renderReport(payload({
      targets: [target("openai-web-search", {
        planned: 30, observed: 30,
        brandInclusion: metric(10, 30),
        brandIndex: { named: index(0.4, 30, 12), recommended: index(null, 24, 6) },
        brandRecommended: metric(6, 24),
      })],
      overall: { brandInclusion: metric(10, 30), includedTargets: ["openai-web-search"] },
    }))

    expect(screen.getAllByText(/Recommended: score not available, some questions have no decided answer yet/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Recommended in 6 of 24 answers/).length).toBeGreaterThan(0)
    expect(screen.queryByText("0")).not.toBeInTheDocument()
    expect(screen.queryByText("0%")).not.toBeInTheDocument()
  })

  it("shows each assistant's own recommended count", () => {
    renderReport(payload({
      targets: [
        target("openai-web-search", {
          brandIndex: { named: index(0.5, 12, 6), recommended: index(0.25, 12, 3) },
          brandRecommended: metric(3, 12),
        }),
        target("anthropic-web-search", {
          brandInclusion: metric(2, 12),
          brandIndex: { named: index(0.2, 12, 2), recommended: index(0.1, 12, 1) },
          brandRecommended: metric(1, 12),
        }),
      ],
      overall: { brandInclusion: metric(8, 24), includedTargets: ["openai-web-search", "anthropic-web-search"] },
    }))

    expect(screen.getAllByText(/Recommended in 3 of 12 answers/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Recommended in 1 of 12 answers/).length).toBeGreaterThan(0)
  })

  it("says a city recommended the brand in 0 of 12 answers", () => {
    renderReport(payload({
      targets: [target("openai-web-search", {
        brandInclusion: metric(4, 12),
        brandIndex: { named: index(0.3, 12, 4), recommended: index(0, 12, 0) },
        brandRecommended: metric(0, 12),
      })],
      cities: [{
        city: "mumbai", observed: 12, brandInclusion: metric(4, 12), competitorInclusion: { c1: metric(3, 12) },
        brandRecommended: metric(0, 12), citationPresence: metric(1, 12), shareOfVoice: metric(1, 2), topDomains: [],
      }],
    }))

    expect(screen.getByRole("region", { name: "Mumbai" })).toHaveTextContent("Recommended in 0 of 12 answers")
    recommendedInTwelveNeverAppears()
  })

  it("hides the score on an old snapshot whose recommended index dropped a need with no labels", () => {
    renderReport(payload({
      questionCount: 2,
      targets: [target("openai-web-search", {
        planned: 48, observed: 48,
        brandInclusion: metric(48, 48),
        brandIndex: {
          named: {
            value: 1, range: { low: 0.9, high: 1 }, decided: 48, undecided: 0,
            ifUndecidedHigh: 1, ifUndecidedLow: 1, missing: [], byCity: [],
            byNeed: [
              { need: "need-a", value: 1, decided: 24, undecided: 0, sum: 24 },
              { need: "need-b", value: 1, decided: 24, undecided: 0, sum: 24 },
            ],
          },
          recommended: {
            value: 1, range: { low: 1, high: 1 }, decided: 24, undecided: 0,
            ifUndecidedHigh: 1, ifUndecidedLow: 1, missing: [], byCity: [],
            byNeed: [{ need: "need-a", value: 1, decided: 24, undecided: 0, sum: 24 }],
          },
        },
        brandRecommended: metric(24, 24),
      })],
      overall: { brandInclusion: metric(48, 48), includedTargets: ["openai-web-search"] },
    }))

    expect(screen.getAllByText(/Recommended: score not available, some questions have no decided answer yet/).length).toBeGreaterThan(0)
    expect(screen.queryByText("100")).not.toBeInTheDocument()
    expect(screen.queryByText(/range 100 to 100/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Simulated range 100 to 100/)).not.toBeInTheDocument()
  })

  it("hides the score on an old snapshot when one city has no labels for one need", () => {
    renderReport(payload({
      questionCount: 2,
      targets: [target("openai-web-search", {
        planned: 4, observed: 4,
        brandInclusion: metric(4, 4),
        brandIndex: {
          named: {
            value: 1, range: { low: 0.9, high: 1 }, decided: 4, undecided: 0,
            ifUndecidedHigh: 1, ifUndecidedLow: 1, missing: [],
            byCity: [
              { city: "delhi", value: 1, range: { low: 0.9, high: 1 } },
              { city: "mumbai", value: 1, range: { low: 0.9, high: 1 } },
            ],
            byNeed: [
              { need: "need-a", value: 1, decided: 2, undecided: 0, sum: 2 },
              { need: "need-b", value: 1, decided: 2, undecided: 0, sum: 2 },
            ],
          },
          recommended: {
            value: 1, range: { low: 1, high: 1 }, decided: 3, undecided: 0,
            ifUndecidedHigh: 1, ifUndecidedLow: 1, missing: [],
            byCity: [
              { city: "delhi", value: 1, range: { low: 1, high: 1 } },
              { city: "mumbai", value: 1, range: { low: 1, high: 1 } },
            ],
            byNeed: [
              { need: "need-a", value: 1, decided: 2, undecided: 0, sum: 2 },
              { need: "need-b", value: 1, decided: 1, undecided: 0, sum: 1 },
            ],
          },
        },
        brandRecommended: metric(3, 3),
      })],
      overall: { brandInclusion: metric(4, 4), includedTargets: ["openai-web-search"] },
      evidence: [
        { taskId: "mumbai-a", targetKey: "openai-web-search", questionId: "need-a", city: "mumbai", mentioned: ["brand"], domains: [], recommended: ["brand"] },
        { taskId: "mumbai-b", targetKey: "openai-web-search", questionId: "need-b", city: "mumbai", mentioned: ["brand"], domains: [], recommended: ["brand"] },
        { taskId: "delhi-a", targetKey: "openai-web-search", questionId: "need-a", city: "delhi", mentioned: ["brand"], domains: [], recommended: ["brand"] },
        { taskId: "delhi-b", targetKey: "openai-web-search", questionId: "need-b", city: "delhi", mentioned: ["brand"], domains: [] },
      ],
    }))

    expect(screen.getAllByText(/Recommended: score not available, some questions have no decided answer yet/).length).toBeGreaterThan(0)
    expect(screen.queryByText("100")).not.toBeInTheDocument()
  })

  it("hides the score when one wording in a need has no labels in a city", () => {
    renderReport(payload({
      questionCount: 2,
      targets: [target("openai-web-search", {
        planned: 4, observed: 4,
        brandInclusion: metric(4, 4),
        brandIndex: {
          named: {
            value: 1, range: { low: 0.9, high: 1 }, decided: 4, undecided: 0,
            ifUndecidedHigh: 1, ifUndecidedLow: 1, missing: [],
            byCity: [
              { city: "delhi", value: 1, range: { low: 0.9, high: 1 } },
              { city: "mumbai", value: 1, range: { low: 0.9, high: 1 } },
            ],
            byNeed: [{ need: "need-a", value: 1, decided: 4, undecided: 0, sum: 4 }],
          },
          recommended: {
            value: 1, range: { low: 1, high: 1 }, decided: 3, undecided: 0,
            ifUndecidedHigh: 1, ifUndecidedLow: 1, missing: [],
            byCity: [
              { city: "delhi", value: 1, range: { low: 1, high: 1 } },
              { city: "mumbai", value: 1, range: { low: 1, high: 1 } },
            ],
            byNeed: [{ need: "need-a", value: 1, decided: 3, undecided: 0, sum: 3 }],
          },
        },
        brandRecommended: metric(3, 3),
      })],
      overall: { brandInclusion: metric(4, 4), includedTargets: ["openai-web-search"] },
      evidence: [
        { taskId: "mumbai-q1", targetKey: "openai-web-search", questionId: "q1", city: "mumbai", mentioned: ["brand"], domains: [], recommended: ["brand"] },
        { taskId: "mumbai-q2", targetKey: "openai-web-search", questionId: "q2", city: "mumbai", mentioned: ["brand"], domains: [], recommended: ["brand"] },
        { taskId: "delhi-q1", targetKey: "openai-web-search", questionId: "q1", city: "delhi", mentioned: ["brand"], domains: [], recommended: ["brand"] },
        { taskId: "delhi-q2", targetKey: "openai-web-search", questionId: "q2", city: "delhi", mentioned: ["brand"], domains: [] },
      ],
    }))

    expect(screen.getAllByText(/Recommended: score not available, some questions have no decided answer yet/).length).toBeGreaterThan(0)
    expect(screen.queryByText("100")).not.toBeInTheDocument()
  })

  it("says recommended is not measured when the judge is off", () => {
    renderReport(payload({
      targets: [target("openai-web-search", { brandIndex: { named: index(0.5, 12, 6) } })],
    }))

    expect(screen.getAllByText(/Recommended: not measured yet/).length).toBeGreaterThan(0)
    expect(screen.getByText(/APP_JUDGE_ENABLED=true/)).toBeVisible()
    expect(screen.queryByText(/Recommended in \d+ of \d+ answers/)).not.toBeInTheDocument()
  })

  it("says there are no clear answers yet when every labelled answer is unclear", () => {
    renderReport(payload({
      targets: [target("openai-web-search", {
        brandInclusion: metric(4, 12),
        brandIndex: { named: index(0.3, 12, 4), recommended: index(null, 0, 0, 12) },
        brandRecommended: metric(0, 0),
      })],
      overall: { brandInclusion: metric(4, 12), includedTargets: ["openai-web-search"] },
      cities: [{
        city: "mumbai", observed: 12, brandInclusion: metric(4, 12), competitorInclusion: { c1: metric(3, 12) },
        brandRecommended: metric(0, 0), citationPresence: metric(1, 12), shareOfVoice: metric(1, 2), topDomains: [],
      }],
    }))

    expect(screen.getAllByText("Recommended: no clear answers yet").length).toBeGreaterThan(0)
    expect(screen.getByRole("region", { name: "Mumbai" })).toHaveTextContent("Recommended: no clear answers yet")
    expect(screen.getByText(/12 labelled answers were unclear and left out of the count/)).toBeVisible()
    expect(screen.queryByText(/Recommended in 0 of 0 answers/)).not.toBeInTheDocument()
    expect(screen.queryByText("0 of 0")).not.toBeInTheDocument()
    expect(screen.queryByText(/score not available/)).not.toBeInTheDocument()
  })
})
