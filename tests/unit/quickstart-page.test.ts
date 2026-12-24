import { describe, expect, it } from "vitest"

import { summarizeQuickstart } from "@/features/quickstart/summarize"
import { localQuickstartAllowed } from "@/server/measurement/quickstart/read-results"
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
    {
      collectorId: "openai-web-search", city: "delhi", question: "Which sunscreen?", answerText: "Harbor is my top pick.",
      costUsd: 0, error: null, named: false, recommended: "no",
      labels: { labelsVersion: "labels-v2", model: "dry-run", answerType: "answer", entities: [], othersRecommended: [] },
    },
  ],
}

describe("quickstart results", () => {
  it("counts named and recommended by city and collector", () => {
    const summary = summarizeQuickstart(dryRun)
    expect(summary.answers).toBe(2)
    expect(summary.labelled).toBe(2)
    expect(summary.named).toBe(1)
    expect(summary.recommended).toBe(1)
    expect(summary.rows).toEqual([
      { city: "mumbai", collectorId: "openai-web-search", answers: 1, named: 1, recommended: 1, labelled: 1, failed: 0 },
      { city: "delhi", collectorId: "openai-web-search", answers: 1, named: 0, recommended: 0, labelled: 1, failed: 0 },
    ])
  })

  it("keeps an empty run empty", () => {
    expect(summarizeQuickstart({ ...dryRun, answers: [] })).toMatchObject({ answers: 0, labelled: 0, named: 0, recommended: 0, rows: [] })
  })

  it("allows the results page only on localhost when the local flag is set", () => {
    expect(localQuickstartAllowed({ APP_LOCAL_QUICKSTART: "true" }, "127.0.0.1:3000")).toBe(true)
    expect(localQuickstartAllowed({ APP_LOCAL_QUICKSTART: "true" }, "localhost:3000")).toBe(true)
    expect(localQuickstartAllowed({ APP_LOCAL_QUICKSTART: "true" }, "example.com")).toBe(false)
    expect(localQuickstartAllowed({}, "127.0.0.1:3000")).toBe(false)
  })
})
