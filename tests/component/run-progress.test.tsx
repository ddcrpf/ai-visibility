import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { RunProgress } from "@/components/runs/run-progress"

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

const base = {
  status: "running", planned: 6, completed: 3, failed: 1, queued: 1, leased: 1,
  unavailable: [{ key: "anthropic-web-search", reason: "disabled" }], snapshotId: null,
  surfaces: [{ key: "openai-web-search", label: "ChatGPT model via the OpenAI API (web search)", apiEstimate: true }],
}

describe("RunProgress", () => {
  it("shows counts, the estimate note and unavailable targets with reasons", () => {
    render(<RunProgress progress={base} />)

    expect(screen.getByText(/are estimates/)).toHaveTextContent("not an exact observation of the ChatGPT or Claude apps")
    expect(screen.getByText("ChatGPT model via the OpenAI API (web search)")).toBeVisible()
    expect(screen.getByText("3 of 6 measurements")).toBeVisible()
    expect(screen.getByText("Failed: 1")).toBeVisible()
    expect(screen.getByText("Queued: 1")).toBeVisible()
    expect(screen.getByText("In progress: 1")).toBeVisible()
    expect(screen.getByText(/anthropic-web-search/)).toHaveTextContent("disabled")
    expect(screen.queryByRole("link", { name: /overview/i })).toBeNull()
  })

  it("names the surfaces actually used and drops the API caveat when none is an API estimate", () => {
    render(<RunProgress progress={{ ...base, unavailable: [], surfaces: [
      { key: "google-ai-overview", label: "Google AI Overviews (licensed feed)", apiEstimate: false },
      { key: "chatgpt-consumer", label: "ChatGPT consumer app (licensed feed)", apiEstimate: false },
    ] }} />)

    expect(screen.getByText("Google AI Overviews (licensed feed)")).toBeVisible()
    expect(screen.getByText("ChatGPT consumer app (licensed feed)")).toBeVisible()
    expect(screen.queryByText(/OpenAI API/)).toBeNull()
    expect(screen.queryByText(/are estimates/)).toBeNull()
  })

  it("links to the overview once the run is terminal", () => {
    render(<RunProgress progress={{ ...base, status: "completed", completed: 5, queued: 0, leased: 0 }} />)

    expect(screen.getByRole("link", { name: /overview/i })).toHaveAttribute("href", "/overview")
  })
})
