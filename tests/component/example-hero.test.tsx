import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { VeloraVisibilityHero } from "@/components/overview/velora/velora-visibility-hero"
import { defaultReportFilters } from "@/features/reporting/search-params"
import { projectSnapshot } from "@/features/reporting/snapshot-projection"
import type { IndexEstimate } from "@/server/measurement/analysis/need-index"
import type { ReportSnapshotPayload, TargetMetrics } from "@/server/measurement/analysis/scoring"

const metric = (numerator: number, denominator: number) => ({
  numerator, denominator, value: denominator === 0 ? null : numerator / denominator,
})

function index(value: number, decided: number, sum: number, range: { low: number; high: number }): IndexEstimate {
  return {
    value, range, decided, undecided: 0,
    ifUndecidedHigh: value, ifUndecidedLow: value, missing: [], byCity: [],
    byNeed: [{ need: "need", value, decided, undecided: 0, sum }],
  }
}

function reportFor(recommended: IndexEstimate, inclusion: ReturnType<typeof metric>) {
  const target: TargetMetrics = {
    targetKey: "openai-web-search", status: "published", planned: inclusion.denominator, observed: inclusion.denominator, failed: 0,
    brandInclusion: inclusion, competitorInclusion: {}, citationPresence: metric(1, inclusion.denominator),
    shareOfVoice: metric(1, inclusion.denominator), topDomains: [],
    brandIndex: { named: index(1, inclusion.denominator, inclusion.numerator, { low: 0.8, high: 1 }), recommended },
    brandRecommended: metric(recommended.byNeed[0].sum, recommended.decided),
  }
  const payload: ReportSnapshotPayload = {
    scoringVersion: "scoring-v1", extractionVersion: "entities-v2", label: "API-backed estimate",
    runId: "run-1", runStatus: "completed", studyVersionId: "sv-1", comparabilityKey: "k".repeat(64),
    brand: "Northstar", market: "IN", language: "en", generatedAt: "2026-11-01T10:00:00.000Z",
    questionCount: 4, targets: [target],
    overall: { brandInclusion: inclusion, includedTargets: ["openai-web-search"] },
    evidence: [], labelsVersion: "labels-v2",
  }
  return projectSnapshot(payload, defaultReportFilters)
}

describe("example overview hero", () => {
  it("shows the recommended range and count for 6 of 24 answers", () => {
    const report = reportFor(index(0.5, 24, 6, { low: 0.333, high: 0.528 }), metric(12, 24))
    render(<VeloraVisibilityHero report={report} />)

    expect(screen.getByText("50")).toBeVisible()
    expect(screen.getByText(/33\.3 to 52\.8/)).toBeVisible()
    expect(screen.getByText("Recommended in 6 of 24 answers")).toBeVisible()
    expect(screen.queryByText(/beside this summary/)).not.toBeInTheDocument()
  })

  it("shows only the count for 3 of 12 answers", () => {
    const report = reportFor(index(0.25, 12, 3, { low: 0.1, high: 0.4 }), metric(6, 12))
    render(<VeloraVisibilityHero report={report} />)

    expect(screen.getByText("Recommended in 3 of 12 answers")).toBeVisible()
    expect(screen.queryByText("25")).not.toBeInTheDocument()
    expect(screen.queryByText(/beside this summary/)).not.toBeInTheDocument()
  })
})
