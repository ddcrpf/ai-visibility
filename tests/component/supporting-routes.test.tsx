import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { IntegrationState } from "@/components/outcomes/integration-state"
import { ProductList } from "@/components/products/product-list"
import { ReportConfiguration } from "@/components/settings/report-configuration"

const savedConfiguration = {
  market: "global" as const,
  language: "english" as const,
  surfaces: ["chatgpt", "google-ai-overviews", "claude"] as const,
  competitors: "Competitor A, Competitor B, Competitor C",
  intentCategories: "Category discovery, Enterprise trust, Agency fit",
  productScope: "Parent brand",
}

describe("supporting routes", () => {
  it("keeps the Starter brand report available while product tracking is locked", () => {
    render(<ProductList brandName="Northstar" products={[]} plan="starter" />)

    expect(screen.getByText("Product tracking requires Pro")).toBeVisible()
    expect(screen.getByText("Your brand report remains available.")).toBeVisible()
    expect(screen.getByText("Northstar")).toBeVisible()
    expect(screen.queryByText("Sample Brand")).toBeNull()
  })

  it("requires confirmation before resetting a comparison baseline", async () => {
    const user = userEvent.setup()
    render(<ReportConfiguration initial={savedConfiguration} />)

    await user.click(screen.getByRole("button", { name: "Save report configuration" }))

    expect(screen.getByRole("alertdialog", { name: "Start a new comparison baseline?" })).toBeVisible()
    expect(screen.getByRole("button", { name: "Keep current configuration" })).toBeVisible()
    await user.click(screen.getByRole("button", { name: "Save and start new baseline" }))
    expect(screen.getByRole("status")).toHaveTextContent("new comparison baseline")
  })

  it("offers explicit actions for disconnected measurement tools", async () => {
    const user = userEvent.setup()
    render(<IntegrationState ga4="not-connected" searchConsole="not-connected" />)

    const connectGa4 = screen.getByRole("button", { name: "Connect GA4" })
    expect(connectGa4).toBeVisible()
    expect(screen.getByRole("button", { name: "Connect Search Console" })).toBeVisible()
    expect(screen.getByText(/does not prove causality/i)).toBeVisible()
    await user.click(connectGa4)
    expect(screen.getByRole("status")).toHaveTextContent("GA4 connection setup")
  })

  it("shows the monitored surfaces in report configuration", () => {
    render(<ReportConfiguration initial={savedConfiguration} />)

    expect(screen.getByRole("button", { name: "ChatGPT" })).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByRole("button", { name: "Claude" })).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByLabelText("ChatGPT logo")).toBeVisible()
  })
})
