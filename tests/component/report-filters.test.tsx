import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { ReportFilters } from "@/components/report/report-filters"
import { defaultReportFilters } from "@/features/reporting/search-params"

describe("report filters", () => {
  it("applies and resets an explicit filter change", async () => {
    const user = userEvent.setup()
    const onApply = vi.fn()
    render(<ReportFilters value={defaultReportFilters} onApply={onApply} />)

    await user.click(screen.getByRole("combobox", { name: "Market" }))
    await user.click(screen.getByRole("option", { name: "India" }))
    await user.click(screen.getByRole("button", { name: "Apply filters" }))

    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({ market: "india" }))

    await user.click(screen.getByRole("button", { name: "Reset filters" }))

    expect(onApply).toHaveBeenLastCalledWith(defaultReportFilters)
  })

  it("synchronizes visible controls when URL-backed values change", () => {
    const onApply = vi.fn()
    const { rerender } = render(<ReportFilters value={defaultReportFilters} onApply={onApply} />)

    rerender(
      <ReportFilters
        value={{ ...defaultReportFilters, market: "india" }}
        onApply={onApply}
      />,
    )

    expect(screen.getByRole("combobox", { name: "Market" })).toHaveTextContent("India")
  })

  it("pairs surface choices with recognizable brand marks", async () => {
    const user = userEvent.setup()
    render(<ReportFilters value={defaultReportFilters} onApply={vi.fn()} />)

    await user.click(screen.getByRole("button", { name: "AI surfaces" }))

    expect(screen.getByLabelText("ChatGPT logo")).toBeVisible()
    expect(screen.getByLabelText("Google AI Overviews logo")).toBeVisible()
    expect(screen.getByLabelText("Claude logo")).toBeVisible()
  })
})
