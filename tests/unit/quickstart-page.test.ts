import { describe, expect, it } from "vitest"

import { summarizeQuickstart } from "@/features/quickstart/summarize"
import { poolConfigFor } from "@/server/db/pool"
import { loadQuickstartPage, localQuickstartAllowed, quickstartReadPoolConfig, readLatestQuickstartRun } from "@/server/measurement/quickstart/read-results"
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
      { city: "mumbai", collectorId: "openai-web-search", answers: 1, named: 1, recommended: 1, recommendedDecided: 1, unclear: 0, labelled: 1, failed: 0 },
      { city: "delhi", collectorId: "openai-web-search", answers: 1, named: 0, recommended: 0, recommendedDecided: 1, unclear: 0, labelled: 1, failed: 0 },
    ])
  })

  it("keeps an empty run empty", () => {
    expect(summarizeQuickstart({ ...dryRun, answers: [] })).toMatchObject({ answers: 0, labelled: 0, named: 0, recommended: 0, rows: [] })
  })

  it("leaves an unclear recommended answer out of the recommended count", () => {
    const summary = summarizeQuickstart({
      ...dryRun,
      answers: [
        { ...dryRun.answers[0], city: "mumbai", named: true, recommended: "yes" },
        { ...dryRun.answers[1], city: "delhi", named: true, recommended: "unclear" },
      ],
    })

    expect(summary.labelled).toBe(2)
    expect(summary.named).toBe(2)
    expect(summary.recommended).toBe(1)
    expect(summary.recommendedDecided).toBe(1)
    expect(summary.unclear).toBe(1)
    expect(summary.rows.find((row) => row.city === "delhi")).toMatchObject({
      named: 1, labelled: 1, recommended: 0, recommendedDecided: 0, unclear: 1,
    })
  })

  it("leaves answers with unknown brand results out of the labelled denominators", () => {
    const unknown = {
      ...dryRun,
      brandId: null,
      answers: dryRun.answers.map((answer) => ({ ...answer, named: null, recommended: null })),
    }
    expect(summarizeQuickstart(unknown)).toMatchObject({ answers: 2, labelled: 0, named: 0, recommended: 0 })
  })

  it("allows the results page only on localhost when the local flag is set", () => {
    expect(localQuickstartAllowed({ APP_LOCAL_QUICKSTART: "true" }, "127.0.0.1:3000")).toBe(true)
    expect(localQuickstartAllowed({ APP_LOCAL_QUICKSTART: "true" }, "localhost:3000")).toBe(true)
    expect(localQuickstartAllowed({ APP_LOCAL_QUICKSTART: "true" }, "[::1]:3000")).toBe(true)
    expect(localQuickstartAllowed({ APP_LOCAL_QUICKSTART: "true" }, "example.com")).toBe(false)
    expect(localQuickstartAllowed({}, "127.0.0.1:3000")).toBe(false)
  })

  it("keeps an empty page when the database answers and no run is stored", async () => {
    await expect(loadQuickstartPage("postgresql://answerledger:answerledger@127.0.0.1:5432/answerledger", async () => null)).resolves.toEqual({
      databaseConfigured: true,
      databaseError: false,
      run: null,
    })
  })

  it("reports a database error when the read fails, without treating it as an empty run", async () => {
    await expect(loadQuickstartPage("postgresql://answerledger:secret-password@127.0.0.1:1/answerledger", async () => {
      throw new Error("connect ECONNREFUSED postgresql://answerledger:secret-password@127.0.0.1:1/answerledger")
    })).resolves.toEqual({
      databaseConfigured: true,
      databaseError: true,
      run: null,
    })
  })

  it("throws when Postgres cannot be reached", async () => {
    await expect(readLatestQuickstartRun("postgresql://answerledger:secret-password@127.0.0.1:1/answerledger")).rejects.toThrow()
  })

  it("gives the results-page database read finite timeouts without changing the shared pool", () => {
    const url = "postgresql://answerledger:answerledger@127.0.0.1:5432/answerledger"
    expect(quickstartReadPoolConfig(url)).toMatchObject({
      connectionTimeoutMillis: 5_000,
      query_timeout: 5_000,
    })
    expect(poolConfigFor(url)).not.toHaveProperty("connectionTimeoutMillis")
    expect(poolConfigFor(url)).not.toHaveProperty("query_timeout")
  })
})
