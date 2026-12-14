import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { SectionError } from "@/components/states/section-error"
import { SectionSkeleton } from "@/components/states/section-skeleton"
import { UpgradeState } from "@/components/states/upgrade-state"

describe("shared dashboard states", () => {
  it("explains a recoverable section failure", () => {
    render(<SectionError title="Claude data is unavailable" onRetry={() => undefined} />)

    expect(screen.getByRole("button", { name: "Retry Claude" })).toBeVisible()
  })

  it("keeps the existing report visible when a capability is locked", () => {
    render(<UpgradeState capability="Product tracking" plan="Pro" />)

    expect(screen.getByText("Your brand report remains available.")).toBeVisible()
  })

  it("announces a loading section without collapsing its layout", () => {
    const { container } = render(<SectionSkeleton label="Loading coverage trend" rows={4} />)

    expect(screen.getByRole("status", { name: "Loading coverage trend" })).toBeVisible()
    expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(4)
  })
})
