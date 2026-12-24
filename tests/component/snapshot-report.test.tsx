import { render, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { CitationChanges } from "@/components/overview/citation-changes"
import { CompetitorTable } from "@/components/overview/competitor-table"
import { CoverageChart } from "@/components/overview/coverage-chart"
import { IntentOutcomes } from "@/components/overview/intent-outcomes"
import { MetricStrip } from "@/components/overview/metric-strip"
import { VeloraOverview } from "@/components/overview/velora/velora-overview"
import { VisibilityQuadrant } from "@/components/overview/visibility-quadrant"
import { VisibilitySummary } from "@/components/overview/visibility-summary"
import { ReportFilters } from "@/components/report/report-filters"
import { ReportEmptyState } from "@/components/report/report-empty-state"
import { defaultReportFilters } from "@/features/reporting/search-params"
import { projectSnapshot } from "@/features/reporting/snapshot-projection"
import type { ReportSnapshotPayload, TargetMetrics } from "@/server/measurement/analysis/scoring"

const metric = (numerator: number, denominator: number) => ({ numerator, denominator, value: numerator / denominator })

const target: TargetMetrics = {
  targetKey: "openai-web-search",
  status: "published",
  planned: 10,
  observed: 10,
  failed: 0,
  brandInclusion: metric(6, 10),
  competitorInclusion: { c1: metric(3, 10) },
  citationPresence: metric(5, 10),
  shareOfVoice: metric(3, 10),
  topDomains: [{ domain: "g2.com", count: 4 }],
}

const payload: ReportSnapshotPayload = {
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
  targets: [target],
  overall: { brandInclusion: metric(6, 10), includedTargets: ["openai-web-search"] },
  evidence: [],
}

const report = projectSnapshot(payload, defaultReportFilters, { c1: "Globex" })

describe("snapshot-backed report rendering", () => {
  it("renders the headline score and honest label", () => {
    render(<VisibilitySummary report={report} />)

    expect(screen.getByText("Recommended: not measured yet")).toBeVisible()
    expect(screen.getByText("API-backed estimate")).toBeVisible()
    expect(screen.queryByText(/calibrated/i)).not.toBeInTheDocument()
    expect(screen.queryByText("60")).not.toBeInTheDocument()
  })

  it("shows an em dash instead of zero for unmeasured metrics", () => {
    render(<MetricStrip report={report} />)

    const position = screen.getByText("Average position").parentElement!
    expect(within(position).getByText("—")).toBeVisible()
    expect(within(position).getByText("Not yet measured")).toBeVisible()
  })

  it("says a measured metric has no earlier report instead of calling it unmeasured", () => {
    render(<MetricStrip report={{ ...report, metrics: { ...report.metrics, mentions: 6, mentionChange: null } }} />)

    const mentions = screen.getByText("Brand mentions").parentElement!
    expect(within(mentions).getByText("6")).toBeVisible()
    expect(within(mentions).getByText("No earlier report")).toBeVisible()
  })

  it("shows an em dash for competitor sentiment and unmeasured share of voice", () => {
    render(<CompetitorTable report={report} />)

    const row = screen.getByText("Globex").closest("tr")!
    expect(within(row).getAllByText("—")).toHaveLength(2)
  })

  it("explains the missing trend, framing and outcomes", () => {
    render(
      <>
        <CoverageChart report={report} />
        <VisibilityQuadrant competitors={report.competitors} />
        <IntentOutcomes outcomes={report.outcomes} />
      </>,
    )

    expect(screen.getAllByText(/^Not yet measured/).length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText("Intent-level outcomes are not measured yet")).toBeVisible()
  })

  it("renders citations without a fabricated change", () => {
    render(<CitationChanges citations={report.citations} />)

    expect(screen.getByText("g2.com", { selector: "p.font-medium" })).toBeVisible()
    expect(screen.queryByText("0")).not.toBeInTheDocument()
  })

  it("renders the whole example study from a snapshot report", () => {
    render(<VeloraOverview report={report} />)

    expect(screen.getByText("API-backed estimate")).toBeVisible()
    expect(screen.getByRole("img", { name: "Recommended score: not measured yet" })).toBeVisible()
  })

  it("links the empty state to onboarding and sign-in", () => {
    render(<ReportEmptyState signedIn={false} devSignInAvailable />)

    expect(screen.getByRole("link", { name: "Start a report" })).toHaveAttribute("href", "/onboarding")
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in")
    expect(screen.getByRole("link", { name: "Development sign-in" })).toHaveAttribute("href", "/dev-sign-in")
  })

  it("offers customer sign-in without the development link when dev auth is off", () => {
    render(<ReportEmptyState signedIn={false} devSignInAvailable={false} />)

    expect(screen.getByRole("link", { name: "Start a report" })).toBeVisible()
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in")
    expect(screen.queryByRole("link", { name: "Development sign-in" })).toBeNull()
  })

  it("never shows zero for brand coverage, mentions or score when nothing is published", () => {
    const empty = projectSnapshot(
      { ...payload, targets: [], overall: { brandInclusion: { numerator: 0, denominator: 0, value: null }, includedTargets: [] } },
      defaultReportFilters,
    )
    render(
      <>
        <VisibilitySummary report={empty} />
        <MetricStrip report={empty} />
        <CompetitorTable report={empty} />
      </>,
    )

    const row = screen.getByText("Acme", { selector: "span" }).closest("tr")!
    expect(within(row).queryByText("0")).not.toBeInTheDocument()
    expect(within(row).queryByText("0%")).not.toBeInTheDocument()
    expect(screen.queryByText("0")).not.toBeInTheDocument()
    expect(within(screen.getByText("Brand mentions").parentElement!).getByText("—")).toBeVisible()
  })

  it("disables market and language filters when the scope is locked", () => {
    render(<ReportFilters lockScope onApply={() => undefined} value={defaultReportFilters} />)

    expect(screen.getByRole("combobox", { name: "Market" })).toBeDisabled()
    expect(screen.getByRole("combobox", { name: "Language" })).toBeDisabled()
    expect(screen.getByRole("combobox", { name: "Period" })).toBeEnabled()
    expect(screen.getByText("Fixed by this report's study")).toBeVisible()
  })

  it("shows the payload market and language in the scope", () => {
    const india = projectSnapshot({ ...payload, market: "IN", language: "hi" }, { ...defaultReportFilters, market: "germany" })
    render(<VisibilitySummary report={india} />)

    expect(screen.getByText("India")).toBeVisible()
    expect(screen.getByText("Hindi")).toBeVisible()
  })
})
