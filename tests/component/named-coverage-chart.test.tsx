import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { CoverageAreaChart } from "@/components/overview/velora/coverage-area-chart"
import { VeloraVisibilityHero } from "@/components/overview/velora/velora-visibility-hero"
import { rapidReportFixture } from "@/features/reporting/fixtures"

describe("named coverage chart and sample score change", () => {
  it("picks the nearest rival from the named score, not the recommended score", () => {
    render(<CoverageAreaChart report={{ ...rapidReportFixture, score: null, namedScore: 67 }} />)

    expect(screen.getByText("Competitor B")).toBeVisible()
    expect(screen.queryByText("Competitor C")).not.toBeInTheDocument()
  })

  it("does not show a score change on the sample when there is no recommended score", () => {
    render(<VeloraVisibilityHero report={{ ...rapidReportFixture, score: null, scoreChange: 6 }} />)

    expect(screen.queryByText(/points since last run/)).not.toBeInTheDocument()
  })
})
