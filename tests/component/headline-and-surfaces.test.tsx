import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { VisibilitySummary } from "@/components/overview/visibility-summary"
import { SurfaceRadialChart } from "@/components/overview/velora/surface-radial-chart"
import { ProductList } from "@/components/products/product-list"
import { defaultReportFilters } from "@/features/reporting/search-params"
import { projectSnapshot } from "@/features/reporting/snapshot-projection"
import type { IndexEstimate } from "@/server/measurement/analysis/need-index"
import type { ReportSnapshotPayload, TargetMetrics } from "@/server/measurement/analysis/scoring"

const metric = (numerator: number, denominator: number) => ({
  numerator, denominator, value: denominator === 0 ? null : numerator / denominator,
})

function index(value: number, decided: number, sum: number): IndexEstimate {
  return {
    value, range: { low: value, high: value }, decided, undecided: 0,
    ifUndecidedHigh: value, ifUndecidedLow: value, missing: [], byCity: [],
    byNeed: [{ need: "need", value, decided, undecided: 0, sum }],
  }
}

function target(overrides: Partial<TargetMetrics> = {}): TargetMetrics {
  return {
    targetKey: "openai-web-search", status: "published", planned: 24, observed: 24, failed: 0,
    brandInclusion: metric(20, 24), competitorInclusion: { c1: metric(18, 24) },
    citationPresence: metric(5, 24), shareOfVoice: metric(3, 24), topDomains: [],
    brandIndex: { named: index(0.5, 24, 12), recommended: index(1, 24, 24) },
    brandRecommended: metric(24, 24),
    ...overrides,
  }
}

function payload(overrides: Partial<ReportSnapshotPayload> = {}): ReportSnapshotPayload {
  return {
    scoringVersion: "scoring-v1", extractionVersion: "entities-v2", label: "API-backed estimate",
    runId: "run-1", runStatus: "completed", studyVersionId: "sv-1", comparabilityKey: "k".repeat(64),
    brand: "Northstar", market: "IN", language: "en", generatedAt: "2026-11-01T10:00:00.000Z",
    questionCount: 4, targets: [target()],
    overall: { brandInclusion: metric(20, 24), includedTargets: ["openai-web-search"] },
    evidence: [], labelsVersion: "labels-v2", ...overrides,
  }
}

describe("headline and surface display", () => {
  it("shows the recommended score, range and count once in the headline", () => {
    const report = projectSnapshot(payload(), defaultReportFilters, { c1: "Harbor" })
    render(<VisibilitySummary report={report} />)

    expect(screen.getAllByText("100")).toHaveLength(1)
    expect(screen.getAllByText(/Recommended in 24 of 24 answers/)).toHaveLength(1)
    expect(screen.getAllByText(/Simulated range/)).toHaveLength(1)
  })

  it("shows a count under 20 decided answers and not available when the score is null", () => {
    render(
      <SurfaceRadialChart
        surfaces={[
          {
            id: "openai-web-search", label: "OpenAI API (web search) · estimate", score: 50, mentions: 3,
            availability: "available", scoreChange: null,
            recommended: { score: 50, range: null, answers: 12, numerator: 3, denominator: 12 },
          },
          {
            id: "anthropic-web-search", label: "Anthropic API (web search) · estimate", score: null, mentions: 8,
            availability: "available", scoreChange: null,
            recommended: { score: null, range: null, answers: 24, numerator: 6, denominator: 24 },
          },
        ]}
      />,
    )

    expect(screen.getByText("3 of 12")).toBeVisible()
    expect(screen.queryByText("50")).not.toBeInTheDocument()
    expect(screen.getByText(/not available/i)).toBeVisible()
  })

  it("shows a named denominator on the products page", () => {
    render(<ProductList brandName="Sample Brand" namedScore={67} namedCount={{ numerator: 43, denominator: 64 }} plan="starter" products={[]} sample />)

    expect(screen.getByText("43 of 64 named")).toBeVisible()
    expect(screen.queryByText("67 named")).not.toBeInTheDocument()
  })
})
