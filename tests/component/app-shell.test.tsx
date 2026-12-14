import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { AppSidebar } from "@/components/app-shell/app-sidebar"
import { MobileNavigation } from "@/components/app-shell/mobile-navigation"
import { SidebarProvider } from "@/components/ui/sidebar"

describe("application shell", () => {
  it("marks the current route and names collapsed navigation", () => {
    render(
      <SidebarProvider>
        <AppSidebar pathname="/sources" />
      </SidebarProvider>,
    )

    expect(screen.getByRole("link", { name: "Sources" })).toHaveAttribute("aria-current", "page")
    expect(screen.getByRole("link", { name: "Overview" })).not.toHaveAttribute("aria-current")
  })

  it("opens and closes mobile navigation with focus restoration", async () => {
    const user = userEvent.setup()
    render(<MobileNavigation pathname="/overview" />)
    const trigger = screen.getByRole("button", { name: "Open navigation" })

    await user.click(trigger)
    expect(screen.getByRole("dialog", { name: "Product navigation" })).toBeVisible()
    await user.keyboard("{Escape}")

    expect(trigger).toHaveFocus()
  })
})
