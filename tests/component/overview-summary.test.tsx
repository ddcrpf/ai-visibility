import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { MetricStrip } from "@/components/overview/metric-strip"
import { SurfaceBreakdown } from "@/components/overview/surface-breakdown"
import { VisibilitySummary } from "@/components/overview/visibility-summary"
import { rapidReportFixture } from "@/features/reporting/fixtures"

describe("overview summary", () => {
  it("shows the calibrated estimate and rapid-run scope without internal methodology", () => {
    render(<VisibilitySummary report={rapidReportFixture} />)

    expect(screen.getByText("Recommended: not measured yet")).toBeVisible()
    expect(screen.getByText("This is a sample, not a measurement.")).toBeVisible()
    expect(screen.getByText("API-backed estimate")).toBeVisible()
    expect(screen.getByText("20 questions")).toBeVisible()
    expect(screen.getByText("Rapid run")).toBeVisible()
    expect(screen.queryByText(/consumer sampling|internal stage|raw prompt/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/points since/)).not.toBeInTheDocument()
  })

  it("renders useful metrics and named surface values", () => {
    render(
      <>
        <MetricStrip report={rapidReportFixture} />
        <SurfaceBreakdown surfaces={rapidReportFixture.surfaces} />
      </>,
    )

    expect(screen.getByText("43")).toBeVisible()
    expect(screen.getByRole("img", { name: "Brand mentions relative to market leader: 43 of 58" })).toBeVisible()
    expect(screen.getByRole("img", { name: /Share of voice composition.*Sample Brand 18.6 percent/i })).toBeVisible()
    expect(screen.getAllByText("Recommended: not measured yet").length).toBeGreaterThan(0)
    expect(screen.getByText("Named in 14 of 20 answers")).toBeVisible()
    expect(screen.getByText("Named in 13 of 20 answers")).toBeVisible()
    expect(screen.getByLabelText("ChatGPT logo")).toBeVisible()
    expect(screen.getByLabelText("Google AI Overviews logo")).toBeVisible()
  })

  it("falls back to readable initials when a surface logo cannot load", () => {
    render(<SurfaceBreakdown surfaces={rapidReportFixture.surfaces} />)

    const logo = screen.getByLabelText("ChatGPT logo")
    const image = logo.querySelector("img")
    expect(image).not.toBeNull()
    fireEvent.error(image as HTMLImageElement)
    expect(logo).toHaveTextContent("CH")
  })
})
