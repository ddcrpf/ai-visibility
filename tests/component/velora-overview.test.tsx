import { render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { VeloraOverview } from "@/components/overview/velora/velora-overview"
import { NumberTicker } from "@/components/velora/number-ticker"
import { rapidReportFixture } from "@/features/reporting/fixtures"

const defaultMatchMedia = window.matchMedia

afterEach(() => {
  Object.defineProperty(window, "matchMedia", { configurable: true, value: defaultMatchMedia })
})

describe("example study overview", () => {
  it("shows the final metric immediately when reduced motion is enabled", async () => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: (query: string) => ({
        matches: query === "(prefers-reduced-motion)",
        media: query,
        onchange: null,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
        dispatchEvent: () => false,
      }),
    })

    render(<NumberTicker value={67} />)

    await waitFor(() => expect(screen.getByText("67", { selector: "[aria-hidden]" })).toBeVisible())
  })

  it("turns the rapid report into an accessible visual narrative", () => {
    render(<VeloraOverview report={rapidReportFixture} />)

    expect(screen.getByRole("heading", { name: "AI visibility overview" })).toBeVisible()
    expect(screen.getByText("Example study")).toBeVisible()
    expect(screen.getByText("API-backed estimate")).toBeVisible()
    expect(screen.getByRole("img", { name: "Recommended score: not measured yet" })).toBeVisible()
    expect(screen.getByRole("img", { name: /AI surface comparison/i })).toBeVisible()
    expect(screen.getAllByText(/Recommended: not measured yet/).length).toBeGreaterThan(0)
    expect(screen.getByRole("img", { name: /Share of voice comparison.*Sample Brand 18.6 percent/i })).toBeVisible()
    expect(screen.getByRole("img", { name: /Source citation map.*Owned content 14 citations/i })).toBeVisible()
  })

  it("shows unavailable surfaces as an explanation instead of charting an invalid value", () => {
    const report = {
      ...rapidReportFixture,
      surfaces: rapidReportFixture.surfaces.map((surface) =>
        surface.id === "claude"
          ? { ...surface, score: null, availability: "unavailable" as const, explanation: "Claude was unavailable for this run." }
          : surface,
      ),
    }

    render(<VeloraOverview report={report} />)

    expect(screen.getByText("Claude was unavailable for this run.")).toBeVisible()
    expect(screen.getByText("0 available surfaces")).toBeInTheDocument()
    expect(screen.getByRole("img", { name: /AI surface comparison/i })).toBeVisible()
  })

})
