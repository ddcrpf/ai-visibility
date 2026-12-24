import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { QuickstartResults } from "@/components/quickstart/quickstart-results"
import type { QuickstartRunView } from "@/server/measurement/quickstart/read-results"

const dryRun: QuickstartRunView = {
  runId: "run-1",
  name: "Sunscreens in India",
  status: "completed",
  dryRun: true,
  spentUsd: 0,
  estimateUsd: 1.2,
  brandId: "northstar",
  brandName: "Northstar",
  createdAt: "2026-12-24T00:00:00.000Z",
  answers: [
    {
      collectorId: "openai-web-search", city: "mumbai", question: "Which sunscreen?", answerText: "Northstar is a solid pick.",
      costUsd: 0, error: null, named: true, recommended: "yes",
      labels: { labelsVersion: "labels-v2", model: "dry-run", answerType: "answer", entities: [], othersRecommended: [] },
    },
  ],
}

describe("quickstart results page", () => {
  it("labels a dry run and shows counts, not percentages", () => {
    render(<QuickstartResults databaseConfigured run={dryRun} />)

    expect(screen.getByText("This is a dry run. The answers are canned. No provider was called.")).toBeVisible()
    expect(screen.getByText("Recommended: 1 of 1 labelled answers")).toBeVisible()
    expect(screen.getByText("Named: 1 of 1 labelled answers")).toBeVisible()
    expect(screen.getByText("Northstar is a solid pick.")).toBeVisible()
    expect(screen.queryByText("100%")).not.toBeInTheDocument()
    expect(screen.getByText(/judge has not been checked against human labels/i)).toBeVisible()
  })

  it("shows an empty state when no run is stored", () => {
    render(<QuickstartResults databaseConfigured run={null} />)

    expect(screen.getByText(/No quickstart run is stored yet/)).toBeVisible()
    expect(screen.queryByText(/Couldn't connect to the database/)).not.toBeInTheDocument()
  })

  it("does not treat labels that omit the brand as zero named and recommended", () => {
    render(<QuickstartResults databaseConfigured run={{
      ...dryRun,
      answers: [{ ...dryRun.answers[0], named: null, recommended: null }],
    }} />)

    expect(screen.getByText("This run was saved before brand results were stored. Run the quickstart again to see them.")).toBeVisible()
    expect(screen.getByText("Named: unknown")).toBeVisible()
    expect(screen.getByText("Recommended: unknown")).toBeVisible()
  })

  it("does not treat a run saved before brand results as zero named and recommended", () => {
    render(<QuickstartResults databaseConfigured run={{
      ...dryRun,
      brandId: null,
      brandName: null,
      answers: [{
        ...dryRun.answers[0],
        named: null,
        recommended: null,
      }],
    }} />)

    expect(screen.getByText("This run was saved before brand results were stored. Run the quickstart again to see them.")).toBeVisible()
    expect(screen.queryByText("Named: 0 of 1 labelled answers")).not.toBeInTheDocument()
    expect(screen.queryByText("Recommended: 0 of 1 labelled answers")).not.toBeInTheDocument()
    expect(screen.queryByText("Labelled: 1 of 1")).not.toBeInTheDocument()
  })

  it("says the database could not be reached, without showing the connection string", () => {
    render(<QuickstartResults databaseConfigured databaseError run={null} />)

    expect(screen.getByText(/Couldn't connect to the database/)).toBeVisible()
    expect(screen.getByText(/Postgres is running/)).toBeVisible()
    expect(screen.getByText(/DATABASE_URL/)).toBeVisible()
    expect(screen.queryByText(/No quickstart run is stored yet/)).not.toBeInTheDocument()
    expect(screen.queryByText(/postgresql:\/\//)).not.toBeInTheDocument()
    expect(screen.queryByText(/answerledger:answerledger/)).not.toBeInTheDocument()
    expect(screen.queryByText(/secret-password/)).not.toBeInTheDocument()
  })
})
