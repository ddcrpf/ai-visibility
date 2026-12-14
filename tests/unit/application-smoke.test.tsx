import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

const { redirectMock } = vi.hoisted(() => ({ redirectMock: vi.fn() }))

vi.mock("next/navigation", () => ({ redirect: redirectMock }))

import HomePage from "@/app/page"

describe("application foundation", () => {
  it("opens the public site", () => {
    render(<HomePage />)

    expect(screen.getByRole("heading", { name: /whether AI assistants recommend your brand/i })).toBeVisible()
    expect(redirectMock).not.toHaveBeenCalled()
  })
})
