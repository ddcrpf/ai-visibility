import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { CompetitorTable } from "@/components/overview/competitor-table"
import { CoverageChart } from "@/components/overview/coverage-chart"
import { VisibilityQuadrant } from "@/components/overview/visibility-quadrant"
import { rapidReportFixture } from "@/features/reporting/fixtures"
import { withUnavailableSurface } from "@/features/reporting/queries"

describe("competitive analytics", () => {
  it("exposes the current values and chart scale to assistive technology", () => {
    render(<CoverageChart report={rapidReportFixture} />)

    expect(screen.getByText("Named coverage scale: 0 to 100")).toBeVisible()
    expect(screen.getByRole("img", { name: /Sample Brand 67 percent/i })).toBeVisible()
  })

  it("preserves the report when one surface is unavailable", () => {
    const report = withUnavailableSurface(rapidReportFixture, "claude")
    render(<CompetitorTable report={report} />)

    expect(screen.getByText("Sample Brand")).toBeVisible()
    expect(screen.getByText("Claude unavailable for this run")).toBeVisible()
  })

  it("visualizes share of voice with branded competitor context", () => {
    render(<CompetitorTable report={rapidReportFixture} />)

    expect(screen.getByRole("img", { name: /Share of voice comparison.*Sample Brand 18.6 percent/i })).toBeVisible()
    expect(screen.getByText(/ranks #3 with 18.6% share of voice.*Competitor A leads/i)).toBeVisible()
    expect(screen.getAllByLabelText("Competitor A logo").length).toBeGreaterThan(0)
    expect(screen.getAllByLabelText("Competitor B logo").length).toBeGreaterThan(0)
  })

  it("provides text equivalents for the visibility position", () => {
    render(<VisibilityQuadrant competitors={rapidReportFixture.competitors} />)

    expect(screen.getByText("Question coverage 0–100")).toBeVisible()
    expect(screen.getByRole("table", { name: "Visibility position data" })).toBeInTheDocument()
  })
})
