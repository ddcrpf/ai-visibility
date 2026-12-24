import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { VisibilitySummary } from "@/components/overview/visibility-summary"
import { TrackingSchedule } from "@/components/settings/tracking-schedule"
import { rapidReportFixture } from "@/features/reporting/fixtures"

describe("tracking schedule settings", () => {
  it("asks for a report before tracking can start", () => {
    render(<TrackingSchedule action={vi.fn()} state={{ hasReport: false, schedule: null }} />)

    expect(screen.getByText(/Run a report first/)).toBeVisible()
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
  })

  it("defaults a new schedule to weekly and offers to start it", () => {
    render(<TrackingSchedule action={vi.fn()} state={{ hasReport: true, schedule: null }} />)

    expect(screen.getByLabelText("Cadence")).toHaveValue("weekly")
    expect(screen.getByLabelText("Pause tracking")).not.toBeChecked()
    expect(screen.getByRole("button", { name: "Start tracking" })).toBeVisible()
  })

  it("shows the saved cadence, pause state, last period and a readable last error", () => {
    render(
      <TrackingSchedule
        action={vi.fn()}
        notice="saved"
        state={{ hasReport: true, schedule: { cadence: "daily", paused: false, lastPeriod: "2026-11-01", lastError: "no-eligible-target" } }}
      />,
    )

    expect(screen.getByRole("status")).toHaveTextContent("Tracking settings saved.")
    expect(screen.getByLabelText("Cadence")).toHaveValue("daily")
    expect(screen.getByText("Last tracked period: 2026-11-01.")).toBeVisible()
    expect(screen.getByText(/none of the report's AI targets is available/)).toBeVisible()
    expect(screen.getByRole("button", { name: "Save tracking" })).toBeVisible()
  })

  it("explains a refused save", () => {
    render(<TrackingSchedule action={vi.fn()} notice="not-allowed" state={{ hasReport: true, schedule: null }} />)

    expect(screen.getByRole("status")).toHaveTextContent("Only an owner or admin can change tracking.")
  })
})

describe("tracked report summary", () => {
  it("labels a tracked report and shows a drop as a signed decrease", () => {
    render(<VisibilitySummary report={{ ...rapidReportFixture, sample: false, recommendedMeasured: true, kind: "scheduled", score: 40, scoreChange: -4, assistants: [{ targetKey: "openai-web-search", label: "OpenAI API (web search) · estimate", fake: false, status: "published", planned: 10, observed: 10, failed: 0, recommended: { score: 40, range: { low: 20, high: 60 }, answers: 24, numerator: 10, denominator: 24, index: 0.4, decided: 24, labelled: 24, totalAnswers: 24 }, named: { score: 60, range: null, answers: 24, numerator: 14, denominator: 24 }, labelledAnswers: 24, totalAnswers: 24 }] }} />)

    expect(screen.getByText("Tracked report")).toBeVisible()
    expect(screen.getByText("-4 points since the last comparable report")).toBeVisible()
  })

  it("shows an increase with a plus sign", () => {
    render(<VisibilitySummary report={{ ...rapidReportFixture, sample: false, recommendedMeasured: true, score: 40, scoreChange: 3, assistants: [{ targetKey: "openai-web-search", label: "OpenAI API (web search) · estimate", fake: false, status: "published", planned: 10, observed: 10, failed: 0, recommended: { score: 40, range: { low: 20, high: 60 }, answers: 24, numerator: 10, denominator: 24, index: 0.4, decided: 24, labelled: 24, totalAnswers: 24 }, named: { score: 60, range: null, answers: 24, numerator: 14, denominator: 24 }, labelledAnswers: 24, totalAnswers: 24 }] }} />)

    expect(screen.getByText("+3 points since the last comparable report")).toBeVisible()
  })
})
