import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { WorkspaceSwitcher } from "@/components/app-shell/workspace-switcher"
import { CityBreakdown } from "@/components/overview/city-breakdown"
import { CompetitorTable } from "@/components/overview/competitor-table"
import { CoverageChart } from "@/components/overview/coverage-chart"
import { RecommendationStatus } from "@/components/overview/recommendation-status"
import { SurfaceBreakdown } from "@/components/overview/surface-breakdown"
import { VisibilitySummary } from "@/components/overview/visibility-summary"
import { ProductList } from "@/components/products/product-list"
import { SidebarProvider } from "@/components/ui/sidebar"
import { defaultReportFilters } from "@/features/reporting/search-params"
import { projectSnapshot } from "@/features/reporting/snapshot-projection"
import type { IndexEstimate } from "@/server/measurement/analysis/need-index"
import { scoreRun, type ObservationInput, type ReportSnapshotPayload, type TargetMetrics } from "@/server/measurement/analysis/scoring"

const metric = (numerator: number, denominator: number) => ({
  numerator, denominator, value: denominator === 0 ? null : numerator / denominator,
})

function index(value: number, decided: number, undecided = 0): IndexEstimate {
  return {
    value, range: { low: Math.max(0, value - 0.1), high: Math.min(1, value + 0.1) },
    decided, undecided, ifUndecidedHigh: value, ifUndecidedLow: value, missing: [], byCity: [],
    byNeed: [{ need: "need", value, decided, undecided, sum: Math.round(value * decided) }],
  }
}

function target(key: string, overrides: Partial<TargetMetrics> = {}): TargetMetrics {
  return {
    targetKey: key, status: "published", planned: 24, observed: 24, failed: 0,
    brandInclusion: metric(12, 24), competitorInclusion: { c1: metric(6, 24) },
    citationPresence: metric(5, 24), shareOfVoice: metric(3, 24), topDomains: [],
    ...overrides,
  }
}

function payload(overrides: Partial<ReportSnapshotPayload> = {}): ReportSnapshotPayload {
  return {
    scoringVersion: "scoring-v1", extractionVersion: "entities-v2", label: "API-backed estimate",
    runId: "run-1", runStatus: "completed", studyVersionId: "sv-1", comparabilityKey: "k".repeat(64),
    brand: "Northstar", market: "IN", language: "en", generatedAt: "2026-11-01T10:00:00.000Z",
    questionCount: 4, targets: [target("openai-web-search")],
    overall: { brandInclusion: metric(12, 24), includedTargets: ["openai-web-search"] },
    evidence: [], ...overrides,
  }
}

/** 20 named of 24, need-weighted named 0.5: 20 of 20 on one need and 0 of 4 on the other. Harbor is named in 18. */
function scoredNamedRankingPayload(): ReportSnapshotPayload {
  const observations: ObservationInput[] = []
  for (let index = 0; index < 20; index += 1) {
    observations.push({
      taskId: `need-a-${index}`,
      targetKey: "openai-web-search",
      questionId: "need-a",
      questionKind: "discovery",
      answerText: index < 18 ? "Northstar and Harbor." : "Northstar.",
      citations: [],
      recommended: index < 6 ? ["northstar"] : [],
    })
  }
  for (let index = 0; index < 4; index += 1) {
    observations.push({
      taskId: `need-b-${index}`,
      targetKey: "openai-web-search",
      questionId: "need-b",
      questionKind: "discovery",
      answerText: "No configured brand is named.",
      citations: [],
      recommended: [],
    })
  }
  const scored = scoreRun({
    plannedByTarget: { "openai-web-search": 24 },
    failedByTarget: {},
    unavailable: [],
    observations,
    brand: { id: "northstar", name: "Northstar", aliases: [] },
    competitors: [{ id: "c1", name: "Harbor", aliases: [] }],
    questions: [
      { id: "need-a", text: "need a", intentId: "need-a", kind: "discovery" },
      { id: "need-b", text: "need b", intentId: "need-b", kind: "discovery" },
    ],
  })
  return payload({
    brand: "Northstar",
    questionCount: 2,
    labelsVersion: "labels-v2",
    ...scored,
  })
}

function renderReport(snapshot: ReportSnapshotPayload) {
  const report = projectSnapshot(snapshot, defaultReportFilters, { c1: "Harbor" })
  render(
    <>
      <VisibilitySummary report={report} />
      <RecommendationStatus surfaces={report.surfaces} />
      <SurfaceBreakdown surfaces={report.surfaces} />
      <CompetitorTable report={report} />
      <CoverageChart report={report} />
      <CityBreakdown cities={report.cities} />
    </>,
  )
  return report
}

describe("dashboard honesty", () => {
  it("leads with recommended, shows named beside it, and says the judge is unchecked", () => {
    renderReport(payload({
      targets: [target("openai-web-search", {
        brandIndex: { named: index(0.5, 24), recommended: index(0.25, 24) },
        brandRecommended: metric(6, 24),
      })],
      labelsVersion: "labels-v2",
    }))

    expect(screen.getAllByText(/Recommended/).length).toBeGreaterThan(0)
    expect(screen.getByText("25")).toBeVisible()
    expect(screen.getAllByText(/Recommended in 6 of 24 answers/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Named in 12 of 24 answers/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/judge has not been checked against human labels/i)).toHaveLength(1)
    expect(screen.getByText("How this is worked out")).toBeVisible()
    expect(screen.queryByText(/named in 50%/i)).not.toBeInTheDocument()
  })

  it("says recommended is not measured when the judge is off, and how to turn it on", () => {
    renderReport(payload({
      targets: [target("openai-web-search", { brandIndex: { named: index(0.5, 24) } })],
    }))

    expect(screen.getAllByText(/Recommended: not measured yet/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/APP_JUDGE_ENABLED=true/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/ANTHROPIC_API_KEY/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/paid calls/).length).toBeGreaterThan(0)
    expect(screen.queryByText("Recommended 50")).not.toBeInTheDocument()
  })

  it("shows small labelled counts as counts, not percentages", () => {
    renderReport(payload({
      targets: [target("openai-web-search", {
        brandInclusion: metric(2, 2),
        brandIndex: { named: index(1, 2), recommended: index(1, 2) },
        brandRecommended: metric(2, 2),
      })],
      overall: { brandInclusion: metric(2, 2), includedTargets: ["openai-web-search"] },
    }))

    expect(screen.getAllByText(/Recommended in 2 of 2 answers/).length).toBeGreaterThan(0)
    expect(screen.queryByText("100% of 2 labelled")).not.toBeInTheDocument()
    expect(screen.queryByText(/index 100/)).not.toBeInTheDocument()
  })

  it("shows how many answers are labelled when only some are labelled", () => {
    renderReport(payload({
      targets: [target("openai-web-search", {
        brandIndex: { named: index(0.5, 24), recommended: index(0.5, 8) },
        brandRecommended: metric(4, 8),
      })],
    }))

    expect(screen.getByText(/16 answers are not labelled/)).toBeVisible()
  })

  it("does not put a named number under recommended for an old snapshot without brandIndex", () => {
    renderReport(payload())

    expect(screen.getAllByText(/Recommended: not measured yet/).length).toBeGreaterThan(0)
    expect(screen.getByText(/no need-weighted recommended score/)).toBeVisible()
    expect(screen.queryByText("50")).not.toBeInTheDocument()
  })

  it("shows each assistant separately and does not blend them", () => {
    renderReport(payload({
      targets: [
        target("openai-web-search", { brandIndex: { named: index(0.5, 24), recommended: index(0.25, 24) }, brandRecommended: metric(6, 24) }),
        target("anthropic-web-search", { brandInclusion: metric(6, 24), brandIndex: { named: index(0.25, 24), recommended: index(0.75, 24) }, brandRecommended: metric(18, 24) }),
      ],
      overall: { brandInclusion: metric(18, 48), includedTargets: ["openai-web-search", "anthropic-web-search"] },
    }))

    expect(screen.getByText(/Recommended is scored per assistant, not blended/)).toBeVisible()
    const openai = screen.getAllByText("Recommended score 25").map((node) => node.closest("li")).find(Boolean)
    const anthropic = screen.getAllByText("Recommended score 75").map((node) => node.closest("li")).find(Boolean)
    expect(openai).toHaveTextContent("OpenAI API (web search) · estimate")
    expect(openai).toHaveTextContent("Recommended in 6 of 24 answers")
    expect(anthropic).toHaveTextContent("Anthropic API (web search) · estimate")
    expect(anthropic).toHaveTextContent("Recommended in 18 of 24 answers")
    expect(openai).not.toHaveTextContent("Recommended score 75")
    expect(anthropic).not.toHaveTextContent("Recommended score 25")
    expect(screen.queryByText(/Recommended score 50/)).not.toBeInTheDocument()
  })

  it("shows only the fake target and labels it fake", () => {
    renderReport(payload({
      targets: [target("fake-web", { brandInclusion: metric(0, 24), brandIndex: { named: index(0, 24) } })],
      overall: { brandInclusion: metric(0, 24), includedTargets: ["fake-web"] },
    }))

    expect(screen.getAllByText(/Fake target/).length).toBeGreaterThan(0)
    expect(screen.queryByText("ChatGPT")).not.toBeInTheDocument()
    expect(screen.queryByText("Google AI Overviews")).not.toBeInTheDocument()
    expect(screen.queryByText("Claude")).not.toBeInTheDocument()
  })

  it("distinguishes a planned target that failed", () => {
    renderReport(payload({
      runStatus: "partial",
      targets: [
        target("fake-web", { brandInclusion: metric(0, 24), brandIndex: { named: index(0, 24) } }),
        target("openai-web-search", { status: "failed", observed: 0, failed: 24, brandInclusion: metric(0, 0) }),
      ],
      overall: { brandInclusion: metric(0, 24), includedTargets: ["fake-web"] },
    }))

    expect(screen.getAllByText(/planned but failed/i).length).toBeGreaterThan(0)
  })

  it("ranks the brand and a rival by the same named calculation", () => {
    renderReport(scoredNamedRankingPayload())

    expect(screen.getAllByText("Named in 20 of 24 answers").length).toBeGreaterThan(0)
    expect(screen.queryByText("Named in 12 of 24 answers")).not.toBeInTheDocument()
    expect(screen.getByRole("row", { name: /Northstar/ })).toHaveTextContent("#1")
    expect(screen.getByRole("row", { name: /Northstar/ })).toHaveTextContent("83%")
    expect(screen.getByRole("row", { name: /Harbor/ })).toHaveTextContent("#2")
    expect(screen.getByRole("row", { name: /Harbor/ })).toHaveTextContent("75%")
    expect(screen.getByRole("row", { name: /Northstar/ })).not.toHaveTextContent("50%")
  })

  it("shows the raw named count when it differs from the need-weighted named score", () => {
    renderReport(scoredNamedRankingPayload())

    expect(screen.getAllByText("Named in 20 of 24 answers").length).toBeGreaterThan(0)
    expect(screen.queryByText("Named in 12 of 24 answers")).not.toBeInTheDocument()
    expect(screen.queryByText(/Named in .*need-weighted/)).not.toBeInTheDocument()
    expect(screen.getByRole("row", { name: /Northstar/ })).toHaveTextContent("83%")
    expect(screen.getByRole("row", { name: /Harbor/ })).toHaveTextContent("75%")
    expect(screen.getAllByText(/weights each need equally/).length).toBeGreaterThan(0)
  })

  it("shows the real brand on the coverage chart and never Sample Brand", () => {
    const report = projectSnapshot(payload({
      targets: [target("openai-web-search", { brandIndex: { named: index(0.5, 24) } })],
    }), defaultReportFilters, { c1: "Harbor" })
    render(<CoverageChart report={{ ...report, trend: [{ date: "Nov 01", series: { Northstar: 50, Harbor: 25 } }] }} />)

    expect(screen.getByRole("img", { name: /Northstar 50 percent/ })).toBeVisible()
    expect(screen.queryByText("Sample Brand")).not.toBeInTheDocument()
  })
})

describe("workspace and brand empty states", () => {
  it("shows an empty workspace instead of Sample Brand", () => {
    render(
      <SidebarProvider>
        <WorkspaceSwitcher brandName={null} workspaceName={null} />
      </SidebarProvider>,
    )
    expect(screen.getByText("No workspace")).toBeVisible()
    expect(screen.queryByText("Sample Brand")).not.toBeInTheDocument()
  })

  it("shows the real workspace and brand", () => {
    render(
      <SidebarProvider>
        <WorkspaceSwitcher brandName="Northstar" workspaceName="Northstar India" />
      </SidebarProvider>,
    )
    expect(screen.getByText("Northstar India")).toBeVisible()
    expect(screen.getByText("Northstar")).toBeVisible()
    expect(screen.queryByText("Sample Brand")).not.toBeInTheDocument()
  })

  it("shows no brand yet on the products page", () => {
    render(<ProductList brandName={null} plan="starter" products={[]} />)
    expect(screen.getByText("No brand yet")).toBeVisible()
    expect(screen.queryByText("Sample Brand")).not.toBeInTheDocument()
  })

  it("labels the sample brand and named score on the products page", () => {
    render(<ProductList brandName="Sample Brand" namedScore={67} namedCount={{ numerator: 43, denominator: 64 }} plan="starter" products={[]} sample />)
    expect(screen.getByText("Sample Brand")).toBeVisible()
    expect(screen.getByText("Sample")).toBeVisible()
    expect(screen.getByText("43 of 64 named")).toBeVisible()
    expect(screen.getByText("Sample report, not a measurement.")).toBeVisible()
  })
})
