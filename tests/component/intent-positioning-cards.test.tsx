import { render, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { PositioningCard } from "@/components/overview/positioning-card"
import { WinLossCard } from "@/components/overview/win-loss-card"
import { defaultReportFilters } from "@/features/reporting/search-params"
import { projectSnapshot } from "@/features/reporting/snapshot-projection"
import { scoreRun, type ObservationInput, type ReportSnapshotPayload } from "@/server/measurement/analysis/scoring"
import type { DefinitionQuestion } from "@/server/measurement/analysis/study-definition"
import fixture from "../fixtures/evidence/positioning.json"

const questions: DefinitionQuestion[] = [
  { id: "app", text: "Which app is best for ordering medicines online?", intentId: "app", kind: "discovery", intent: "discovery", language: "en" },
  { id: "local", text: "Best online pharmacy in {city}?", intentId: "local", kind: "discovery", intent: "local", language: "en" },
  { id: "vs", text: "Acme Pharmacy vs PharmEasy: which is better in {city}?", intentId: "vs", kind: "recognition", intent: "comparison", language: "en" },
]

const OPENAI = "openai-web-search"
const ANTHROPIC = "anthropic-web-search"

function obs(id: string, targetKey: string, questionId: string, answerText: string): ObservationInput {
  const questionKind = questions.find((question) => question.id === questionId)!.kind
  return { taskId: id, targetKey, questionId, questionKind, city: "mumbai", answerText, citations: [] }
}

/** The 2026-11-01 Mumbai live check, reduced to the facts it reported. */
function mumbaiReport() {
  const comparison = fixture.answers[0]
  const observations = [
    obs("1", OPENAI, "app", "Popular apps: **Acme Pharmacy**, **PharmEasy**, **Apollo 24|7** and **Netmeds**."),
    obs("2", ANTHROPIC, "app", "Acme Pharmacy, PharmEasy and Netmeds are the most used apps."),
    obs("3", OPENAI, "local", "- **PharmEasy** - wide range\n- **Apollo 24|7** - express\n- **DavaNinja** - 30 minutes"),
    obs("4", ANTHROPIC, "local", "PharmEasy and Netmeds deliver across Mumbai."),
    { ...obs("5", ANTHROPIC, "vs", comparison.answerText), citations: comparison.citations },
    obs("6", OPENAI, "vs", fixture.answers[1].answerText),
  ]
  const scored = scoreRun({
    plannedByTarget: { [OPENAI]: 3, [ANTHROPIC]: 3 }, failedByTarget: {}, unavailable: [], observations,
    brand: fixture.brand, competitors: fixture.competitors, cities: ["mumbai"], questions,
  })
  const payload: ReportSnapshotPayload = {
    scoringVersion: "scoring-v1", extractionVersion: "entities-v2", label: "API-backed estimate", runId: "run-1", runStatus: "completed",
    studyVersionId: "sv-1", comparabilityKey: "k".repeat(64), brand: "Acme Pharmacy", market: "IN", language: "en",
    generatedAt: "2026-11-01T10:00:00.000Z", questionCount: 3, ...scored,
  }
  return projectSnapshot(payload, defaultReportFilters, { pharmeasy: "PharmEasy" })
}

describe("Where you win and lose", () => {
  it("shows inclusion, the top competitor and a lost question per intent for the Mumbai example", () => {
    render(<WinLossCard intents={mumbaiReport().intents} />)

    const discovery = screen.getByRole("region", { name: "Discovery, English" })
    expect(within(discovery).getByText("100%")).toBeVisible()
    expect(within(discovery).getByText("No question lost to a competitor.")).toBeVisible()
    const local = screen.getByRole("region", { name: "Local and fast delivery, English" })
    expect(within(local).getByText("0%")).toBeVisible()
    expect(within(local).getByText(/named in 0 of 2 answers/)).toBeVisible()
    expect(within(local).getByText("Top competitor: PharmEasy (2 answers)")).toBeVisible()
    expect(within(local).getByText("Best online pharmacy in Mumbai?")).toBeVisible()
    expect(within(local).getByText(/named instead: PharmEasy, Apollo 24\|7, DavaNinja/)).toBeVisible()
    expect(screen.queryByText(/API|consumer/)).not.toBeInTheDocument()
  })

  it("shows a neutral empty state for older snapshots and untagged questions", () => {
    const { rerender } = render(<WinLossCard />)
    expect(screen.getByText(/built before results were grouped by buyer intent/)).toBeVisible()
    rerender(<WinLossCard intents={[]} />)
    expect(screen.getByText(/carry a buyer intent/)).toBeVisible()
  })
})

describe("How AI describes you", () => {
  it("shows the verdict, its matched phrase, quotes with sources and claims against you", () => {
    render(<PositioningCard positioning={mumbaiReport().positioning} />)

    expect(screen.getByText("Comparisons: leans to you in 1, to a competitor in 0, no clear verdict in 1.")).toBeVisible()
    const mumbai = screen.getByRole("region", { name: "Mumbai" })
    const answers = within(mumbai).getAllByRole("article")
    expect(within(answers[0]).getByText("Anthropic API (web search) · estimate")).toBeVisible()
    expect(within(answers[0]).getByText("Leans to you")).toBeVisible()
    expect(within(answers[0]).getByText("Acme Pharmacy is the safer default")).toBeVisible()
    expect(within(answers[0]).getByRole("link", { name: "business-standard.com" })).toHaveAttribute(
      "href", "https://www.business-standard.com/article/acmepharma-pharmeasy",
    )
    expect(within(answers[1]).getByText("OpenAI API (web search) · estimate")).toBeVisible()
    expect(within(answers[1]).getByText("No clear verdict")).toBeVisible()
    expect(screen.getByText(/PharmEasy is stronger on discounts \(1\)/)).toBeVisible()
    expect(screen.queryByText(/consumer sampling|internal stage|raw prompt/i)).not.toBeInTheDocument()
  })

  it("says when an answer never names the brand", () => {
    render(<PositioningCard positioning={{
      verdicts: { you: 0, competitor: 0, none: 0 }, inYourFavour: [], againstYou: [],
      groups: [{ id: "delhi", name: "Delhi", answers: [{ id: "a", question: "Is Acme Pharmacy safe?", surface: "Claude", verdict: null, quotes: [] }] }],
    }} />)
    expect(screen.getByText("Your brand is not named in the answer text.")).toBeVisible()
    expect(screen.queryByText(/Comparisons:/)).not.toBeInTheDocument()
  })

  it("shows a neutral empty state for older snapshots and reports without brand questions", () => {
    const { rerender } = render(<PositioningCard />)
    expect(screen.getByText(/built before answers about your brand were analysed/)).toBeVisible()
    rerender(<PositioningCard positioning={{ verdicts: { you: 0, competitor: 0, none: 0 }, groups: [], inYourFavour: [], againstYou: [] }} />)
    expect(screen.getByText(/asked no comparison or brand questions/)).toBeVisible()
  })
})
