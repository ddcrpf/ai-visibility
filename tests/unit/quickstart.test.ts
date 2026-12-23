import { describe, expect, it, vi } from "vitest"

import type { MeasurementConnector } from "@/server/measurement/contracts"
import { estimateStudy, executeStudy, type StudyConfig } from "@/server/measurement/quickstart/run"
import { memoryStore } from "@/server/measurement/quickstart/store"
import { APIFY_FREE_PLAN_USD, UNKNOWN_CALL_CEILING_USD } from "@/server/measurement/pricing"
import sunscreens from "../../examples/sunscreens-india.json"

const config = sunscreens as StudyConfig

describe("quickstart", () => {
  it("estimates Apify per result, with city for Google and country for ChatGPT, before any call", () => {
    const fetchImpl = vi.fn<typeof fetch>()
    const estimate = estimateStudy({ ...config, collectors: ["apify-google-aio", "apify-chatgpt"], judge: false }, {}, 5)
    expect(estimate.lines.map((line) => [line.collectorId, line.locationSupport, line.worstCaseUsdEach])).toEqual([
      ["apify-google-aio", "city", APIFY_FREE_PLAN_USD.googlePage + APIFY_FREE_PLAN_USD.googleAiOverview],
      ["apify-chatgpt", "country", APIFY_FREE_PLAN_USD.chatGptSearch],
    ])
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it("estimates a city-by-city OpenAI run and a dry run makes no fetch calls", async () => {
    const estimate = estimateStudy(config, { APP_OPENAI_MODEL: "gpt-6.1-sol" }, 2)
    expect(estimate.lines[0]).toMatchObject({ collectorId: "openai-web-search", locationSupport: "city", calls: 2 })
    expect(estimate.worstCaseUsd).toBeGreaterThan(0)
    expect(estimate.worstCaseUsd).toBeLessThan(2)
    const fetchImpl = vi.fn<typeof fetch>()
    const report = await executeStudy(config, { dryRun: true, capUsd: 2, fetchImpl, env: {} })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(report.status).toBe("completed")
    expect(report.spentUsd).toBe(0)
    expect(report.results.map((row) => row.city)).toEqual(["mumbai", "delhi"])
    expect(report.results[0]?.labels?.entities.find((entity) => entity.id === "lumen")?.condition).toBe("extra-condition")
    expect(report.results[0]?.answerText).toContain("Mumbai")
    const store = memoryStore()
    await store.save(report)
    expect(store.reports).toHaveLength(1)
  })

  it("refuses a paid run without confirmation and stops before a call that would pass the cap", async () => {
    const unconfirmed = await executeStudy(config, { dryRun: false, confirmed: false, capUsd: 2, env: { OPENAI_API_KEY: "test" } })
    expect(unconfirmed.status).toBe("needs-confirmation")
    expect(unconfirmed.results).toEqual([])
    let calls = 0
    const connector: MeasurementConnector = {
      id: "openai-web-search",
      locationSupport: "city",
      async collect({ plan, target, task, budget }) {
        calls += 1
        budget?.admitRequest()
        return {
          taskKey: task.key, targetKey: target.key, connectorId: target.connectorId, connectorVersion: target.connectorVersion,
          sourceClass: target.sourceClass, model: target.model, market: plan.market, language: plan.language,
          ...(task.city ? { city: task.city } : {}), answerText: "Harbor is a good option.", citations: [],
          usage: { inputTokens: 0, outputTokens: 0, searchCalls: 0 }, providerRequestId: null, collectedAt: "2026-12-16T00:00:00Z",
        }
      },
    }
    const report = await executeStudy(
      { ...config, judge: false, collectors: ["openai-web-search"] },
      { dryRun: false, confirmed: true, capUsd: UNKNOWN_CALL_CEILING_USD * 0.5, env: { APP_OPENAI_MODEL: "not-a-priced-model" }, connectors: new Map([["openai-web-search", connector]]) },
    )
    expect(calls).toBe(0)
    expect(report.status).toBe("capped")
  })

  it("spends the measured ceiling and stops before the next call", async () => {
    let calls = 0
    const connector: MeasurementConnector = {
      id: "openai-web-search", locationSupport: "city",
      async collect({ plan, target, task, budget }) {
        calls += 1
        budget?.admitRequest()
        return {
          taskKey: task.key, targetKey: target.key, connectorId: target.connectorId, connectorVersion: target.connectorVersion,
          sourceClass: target.sourceClass, model: target.model, market: plan.market, language: plan.language,
          ...(task.city ? { city: task.city } : {}), answerText: "Harbor is a good option.", citations: [],
          usage: { inputTokens: 0, outputTokens: 0, searchCalls: 0 }, providerRequestId: null, collectedAt: "2026-12-16T00:00:00Z",
        }
      },
    }
    const report = await executeStudy(
      { ...config, judge: false },
      {
        dryRun: false, confirmed: true, capUsd: UNKNOWN_CALL_CEILING_USD + 0.01,
        env: { APP_OPENAI_MODEL: "not-a-priced-model" },
        connectors: new Map([["openai-web-search", connector]]),
      },
    )
    expect(calls).toBe(1)
    expect(report.status).toBe("capped")
    expect(report.spentUsd).toBeCloseTo(UNKNOWN_CALL_CEILING_USD)
  })
})
