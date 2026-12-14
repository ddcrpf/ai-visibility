import { mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { gunzipSync } from "node:zlib"
import { describe, expect, it, vi } from "vitest"
import { createBrightDataChatGptConnector } from "../../src/server/measurement/connectors/brightdata-chatgpt"
import { rawFileName } from "../../src/server/measurement/connectors/raw-store"
import type { CollectionInput, FrozenTarget, MeasurementPlan } from "../../src/server/measurement/contracts"
import { createRequestBudget } from "../../src/server/measurement/worker/connector-dispatch"

const target: FrozenTarget = {
  key: "chatgpt-consumer", connectorId: "brightdata-chatgpt", connectorVersion: "brightdata-chatgpt-v1",
  sourceClass: "licensed-feed", model: null, enabled: true, markets: ["IN"], languages: ["en"], supportsCitations: true,
}
const task = { key: "task-1", targetKey: target.key, questionId: "q1", questionText: "Which vitamin C serum is best for the face?", repetition: 1 }
const plan: MeasurementPlan = {
  runId: "r", organizationId: "o", studyVersionId: "v", market: "IN", language: "en", targets: [target], unavailable: [], tasks: [task],
}
const limits = { version: "connector-limits-v1" as const, maxRequests: 1, maxSearchCalls: 2, maxOutputTokens: 100, maxRetries: 0 }
const input = (): CollectionInput => ({ plan, target, task, budget: createRequestBudget(limits) })

const record = {
  answer_text: "plain", answer_text_markdown: "Try **Acme** or Minimalist.", web_search_triggered: true, model: null, ads: null,
  citations: [
    { url: "https://example.com/a?utm_source=chatgpt.com", title: "A", cited: true },
    { url: "https://example.com/b", title: "B", cited: false },
  ],
}

function vendor(statuses: string[], snapshot: unknown = [record]) {
  return vi.fn<typeof fetch>(async (url) => {
    const path = String(url)
    if (path.includes("/trigger")) return Response.json({ snapshot_id: "sd_1" })
    if (path.includes("/progress/")) return Response.json({ status: statuses.shift() ?? "ready" })
    return Response.json(snapshot)
  })
}

describe("Bright Data ChatGPT connector", () => {
  it("starts a capture, waits until it is ready and returns the answer with only the cited sources", async () => {
    const fetchImpl = vendor(["running", "ready"])
    const rawDir = mkdtempSync(join(tmpdir(), "raw-"))
    const sleep = vi.fn(async () => undefined)
    const observation = await createBrightDataChatGptConnector({ apiToken: "test-token-not-real", datasetId: "gd_x", fetchImpl, rawDir, sleep }).collect(input())
    const [url, init] = fetchImpl.mock.calls[0]
    expect(String(url)).toBe("https://api.brightdata.com/datasets/v3/trigger?dataset_id=gd_x&include_errors=true")
    expect(JSON.parse(init?.body as string)).toEqual([{ url: "https://chatgpt.com/", prompt: task.questionText, country: "IN", web_search: false }])
    expect(sleep).toHaveBeenCalledTimes(1)
    expect(observation).toMatchObject({
      answerText: "Try **Acme** or Minimalist.", model: null, returnedModel: null, providerRequestId: "sd_1", adsShown: false,
      citations: [{ url: "https://example.com/a", title: "A", kind: "search" }],
      usage: { inputTokens: 0, outputTokens: 0, searchCalls: 1 },
    })
    expect(JSON.parse(gunzipSync(readFileSync(join(rawDir, rawFileName("task-1")))).toString()).citations).toHaveLength(2)
  })

  it("fails instead of scoring a failed, empty or errored capture", async () => {
    const connector = (fetchImpl: typeof fetch) => createBrightDataChatGptConnector({ apiToken: "t", datasetId: "gd_x", fetchImpl, sleep: async () => undefined })
    await expect(connector(vendor(["failed"])).collect(input())).rejects.toThrow("capture failed")
    await expect(connector(vendor([], [])).collect(input())).rejects.toThrow("empty")
    await expect(connector(vendor([], [{ error: "blocked" }])).collect(input())).rejects.toThrow("error")
    await expect(connector(vendor([], [{ answer_text: " " }])).collect(input())).rejects.toThrow("no answer")
  })

  it("times out when the capture is not ready in time", async () => {
    const fetchImpl = vendor(Array(50).fill("running"))
    const connector = createBrightDataChatGptConnector({ apiToken: "t", datasetId: "gd_x", fetchImpl, timeoutMs: 25, pollMs: 10, sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)) })
    await expect(connector.collect(input())).rejects.toMatchObject({ code: "timeout" })
  })
})
