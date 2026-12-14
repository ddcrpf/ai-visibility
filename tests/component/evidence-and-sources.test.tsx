import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { CitationChanges } from "@/components/overview/citation-changes"
import { IntentOutcomes } from "@/components/overview/intent-outcomes"
import { SourceDistribution } from "@/components/overview/source-distribution"
import { SourceRankings } from "@/components/sources/source-rankings"
import { rapidReportFixture } from "@/features/reporting/fixtures"

describe("evidence and sources", () => {
  it("opens customer-safe evidence and restores focus", async () => {
    const user = userEvent.setup()
    render(<IntentOutcomes outcomes={rapidReportFixture.outcomes} />)
    const trigger = screen.getByRole("button", { name: /Enterprise measurement trust/i })

    await user.click(trigger)

    expect(screen.getByRole("dialog", { name: "Enterprise measurement trust" })).toBeVisible()
    expect(screen.getByText("ChatGPT and Claude")).toBeVisible()
    expect(screen.getByLabelText("ChatGPT logo")).toBeVisible()
    expect(screen.getByLabelText("Claude logo")).toBeVisible()
    expect(screen.queryByText(/exact prompt|raw answer|internal weight/i)).not.toBeInTheDocument()
    await user.keyboard("{Escape}")
    expect(trigger).toHaveFocus()
  })

  it("supports arrow navigation across citation tabs", async () => {
    const user = userEvent.setup()
    render(<CitationChanges citations={rapidReportFixture.citations} />)
    const top = screen.getByRole("tab", { name: "Top sources" })

    expect(screen.getByLabelText("example.com logo")).toBeVisible()
    top.focus()
    await user.keyboard("{ArrowRight}")

    expect(screen.getByRole("tab", { name: "New this run" })).toHaveFocus()
  })

  it("summarizes total citations and the largest source category", () => {
    render(<SourceDistribution sources={rapidReportFixture.sources} />)

    expect(screen.getByText(/43 citations/i)).toBeVisible()
    expect(screen.getByText(/Owned content is the largest source category/i)).toBeVisible()
  })

  it("renders a useful empty state when no source evidence is available", () => {
    render(<SourceDistribution sources={[]} />)

    expect(screen.getByText("No source evidence yet")).toBeVisible()
    expect(screen.getByText(/Run a new visibility report/i)).toBeVisible()
  })

  it("ranks cited domains and exposes competitor overlap", async () => {
    const user = userEvent.setup()
    render(<SourceRankings citations={rapidReportFixture.citations} />)

    expect(screen.getByText("example.com")).toBeVisible()
    expect(screen.getAllByLabelText("example.com logo").length).toBeGreaterThan(0)
    expect(screen.getByText("Competitor source overlap")).toBeVisible()
    await user.click(screen.getByRole("tab", { name: "Pages" }))
    expect(screen.getByText("AI Brand Visibility Research")).toBeVisible()
  })
})
