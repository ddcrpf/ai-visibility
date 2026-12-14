import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { CheckoutPanel } from "@/components/billing/checkout-panel"

const noop = () => undefined

describe("checkout panel when payments are not configured", () => {
  it("hides Continue to payment and says payments are coming soon", () => {
    render(<CheckoutPanel selected="growth" mode={{ kind: "unconfigured" }} signedIn action={noop} />)

    expect(screen.queryByRole("button", { name: "Continue to payment" })).toBeNull()
    expect(screen.getByText("Payments coming soon. Checkout is not open yet.")).toBeVisible()
  })

  it("keeps Continue to payment for the development simulator", () => {
    render(<CheckoutPanel selected="growth" mode={{ kind: "simulator" }} signedIn action={noop} />)

    expect(screen.getByRole("button", { name: "Continue to payment" })).toBeVisible()
  })
})
