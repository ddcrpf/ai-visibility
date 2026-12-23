import { describe, expect, it, vi } from "vitest"

import type { MeasurementConnector, MeasurementObservation } from "@/server/measurement/contracts"
import { collectorWorstCaseUsd, judgeWorstCaseUsd, apifyUsdPerResult } from "@/server/measurement/pricing"
import { assertCityQuestions, estimateStudy, executeStudy, selectJudge, type StudyConfig } from "@/server/measurement/quickstart/run"
import sunscreens from "../../examples/sunscreens-india.json"

const config = sunscreens as StudyConfig

function observation(input: { plan: { market: string; language: string }; target: { key: string; connectorId: string; connectorVersion: string; sourceClass: "provider-api" | "licensed-feed"; model: string | null }; task: { key: string; city?: string } }, usage = { inputTokens: 10, outputTokens: 10, searchCalls: 1 }): MeasurementObservation {
  return {
    taskKey: input.task.key, targetKey: input.target.key, connectorId: input.target.connectorId, connectorVersion: input.target.connectorVersion,
    sourceClass: input.target.sourceClass, model: input.target.model, market: input.plan.market, language: input.plan.language,
    ...(input.task.city ? { city: input.task.city } : {}), answerText: "Harbor is a good option.", citations: [],
    usage, providerRequestId: null, collectedAt: "2026-12-16T00:00:00Z",
  }
}

describe("review fixes", () => {
  it("prices the judge with the model that will be called", () => {
    expect(selectJudge({ ANTHROPIC_API_KEY: "k" })).toEqual({ provider: "anthropic", model: "claude-haiku-5-5" })
    const estimate = estimateStudy(config, { ANTHROPIC_API_KEY: "k" }, 5)
    expect(estimate.judgeWorstCaseUsdEach).toBe(judgeWorstCaseUsd("claude-haiku-5-5"))
    expect(estimate.judgeWorstCaseUsdEach).not.toBe(judgeWorstCaseUsd("gpt-6.1-sol"))
  })

  it("reserves more than the old 4,000-token input ceiling", () => {
    const reserved = collectorWorstCaseUsd("gpt-6.1-sol")
    const old = (4_000 * 2 + 8_000 * 10) / 1_000_000 + 5 * 0.01
    expect(reserved).toBeGreaterThan(old)
    expect(() => estimateStudy({ ...config, questions: [{ id: "long", text: "x".repeat(4_001) }] })).toThrow(/longer than/)
  })

  it("charges a collector call that records usage and then throws", async () => {
    let calls = 0
    const connector: MeasurementConnector = {
      id: "openai-web-search", locationSupport: "city",
      async collect({ budget }) {
        calls += 1
        budget?.admitRequest()
        budget?.recordUsage({ inputTokens: 10, outputTokens: 10, searchCalls: 1 })
        throw new Error("cut off after billing")
      },
    }
    const report = await executeStudy(
      { ...config, judge: false, cities: ["mumbai"] },
      { dryRun: false, confirmed: true, capUsd: 5, env: { APP_OPENAI_MODEL: "gpt-6.1-sol" }, connectors: new Map([["openai-web-search", connector]]) },
    )
    expect(calls).toBe(1)
    expect(report.spentUsd).toBeGreaterThan(0)
    expect(report.results[0]?.error).toMatch(/cut off/)
  })

  it("keeps the collected answer when the judge fails, and charges the judge call", async () => {
    const connector: MeasurementConnector = {
      id: "openai-web-search", locationSupport: "city",
      async collect(input) {
        input.budget?.admitRequest()
        return observation(input)
      },
    }
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({
      status: "completed", output: [{ content: [{ type: "output_text", text: "not-json" }] }],
      usage: { input_tokens: 20, output_tokens: 20 },
    }), { status: 200 }))
    const report = await executeStudy(
      { ...config, cities: ["mumbai"] },
      {
        dryRun: false, confirmed: true, capUsd: 5, fetchImpl,
        env: { OPENAI_API_KEY: "k", APP_OPENAI_MODEL: "gpt-6.1-sol" },
        connectors: new Map([["openai-web-search", connector]]),
      },
    )
    expect(report.results[0]?.answerText).toBe("Harbor is a good option.")
    expect(report.results[0]?.error).toBeTruthy()
    expect(report.spentUsd).toBeGreaterThan(report.results[0]?.costUsd === undefined ? 0 : 0)
    expect(report.results[0]?.costUsd).toBeGreaterThan(0)
  })

  it("refuses a multi-city country-only study whose questions do not name the city", () => {
    expect(() => assertCityQuestions({ ...config, collectors: ["apify-chatgpt"], questions: [{ id: "q", text: "Best sunscreen?" }] })).toThrow(/\{city\}/)
    expect(() => assertCityQuestions({ ...config, collectors: ["apify-chatgpt"] })).not.toThrow()
  })

  it("refuses a paid judged run with no judge key", async () => {
    await expect(executeStudy(config, { dryRun: false, confirmed: true, capUsd: 5, env: {} })).rejects.toThrow(/OPENAI_API_KEY|judge/i)
  })

  it("does not call an add-on collector while its enable flag is off", async () => {
    await expect(executeStudy(
      { ...config, collectors: ["apify-google-aio"], judge: false },
      { dryRun: false, confirmed: true, capUsd: 5, env: { APIFY_TOKEN: "t" } },
    )).rejects.toThrow(/APP_ENABLE_APIFY/)
  })

  it("does not let one Apify override under-price the other actor", () => {
    expect(apifyUsdPerResult("chatgpt", { APIFY_USD_PER_RESULT: "0.0075" })).toBe(0.2)
    expect(apifyUsdPerResult("google", { APIFY_GOOGLE_USD_PER_RESULT: "0.01" })).toBe(0.01)
  })

  it("deduplicates collectors and records the repetition", async () => {
    const report = await executeStudy({ ...config, collectors: ["openai-web-search", "openai-web-search"], repetitions: 2, judge: false }, { dryRun: true })
    expect(report.results).toHaveLength(4)
    expect(new Set(report.results.map((row) => row.taskKey)).size).toBe(4)
    expect(report.results.map((row) => row.repetition).sort()).toEqual([1, 1, 2, 2])
  })

  it("rejects an infinite spend cap", () => {
    expect(() => estimateStudy(config, {}, Number.POSITIVE_INFINITY)).toThrow(/finite/)
  })

  it("charges the reserve when token usage is incomplete", async () => {
    const connector: MeasurementConnector = {
      id: "openai-web-search", locationSupport: "city",
      async collect(input) {
        input.budget?.admitRequest()
        return observation(input, { inputTokens: 0, outputTokens: 0, searchCalls: 2 })
      },
    }
    const report = await executeStudy(
      { ...config, judge: false, cities: ["mumbai"] },
      { dryRun: false, confirmed: true, capUsd: 5, env: { APP_OPENAI_MODEL: "gpt-6.1-sol" }, connectors: new Map([["openai-web-search", connector]]) },
    )
    expect(report.spentUsd).toBeCloseTo(collectorWorstCaseUsd("gpt-6.1-sol"))
  })
})
