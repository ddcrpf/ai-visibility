import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { CheckoutPanel } from "@/components/billing/checkout-panel"
import { LandingPage } from "@/components/marketing/landing-page"

describe("landing page", () => {
  it("offers a workspace and a sample report", () => {
    render(<LandingPage />)
    expect(screen.getByRole("heading", { name: /whether AI assistants recommend your brand/i })).toBeVisible()
    expect(screen.getByRole("link", { name: "Start a workspace" })).toHaveAttribute("href", "/sign-up")
    expect(screen.getByRole("link", { name: "View the sample report" })).toHaveAttribute("href", "/overview")
  })
})

describe("checkout panel", () => {
  it("shows the selected plan and sends a signed-out visitor to sign in", () => {
    render(
      <CheckoutPanel
        selected="starter"
        mode={{ kind: "paddle", environment: "sandbox", clientToken: "test_abc", prices: { starter: "pri_starter1", growth: "pri_growth1" } }}
        signedIn={false}
        action={() => undefined}
      />,
    )
    expect(screen.getByRole("heading", { name: "Checkout" })).toBeVisible()
    expect(screen.getByText("Paddle sandbox")).toBeVisible()
    expect(screen.getAllByText("₹1,000").length).toBeGreaterThan(0)
    expect(screen.getByRole("link", { name: "Sign in to pay" })).toHaveAttribute("href", "/sign-in?next=%2Fbilling%3Fplan%3Dstarter")
  })
})
