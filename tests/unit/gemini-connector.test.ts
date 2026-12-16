import { describe, expect, it, vi } from "vitest"

import { createGeminiConnector, geminiBody } from "@/server/measurement/connectors/gemini"
import type { FrozenTarget, MeasurementPlan, MeasurementTask } from "@/server/measurement/contracts"
import { createRequestBudget, CONNECTOR_LIMITS } from "@/server/measurement/worker/connector-dispatch"

const task: MeasurementTask = { key: "k", targetKey: "gemini-google-search", questionId: "q", questionText: "Best sunscreen?", repetition: 1, city: "mumbai" }
const target: FrozenTarget = { key: task.targetKey, connectorId: task.targetKey, connectorVersion: "gemini-grounding-v1", sourceClass: "provider-api", model: "gemini-2.5-flash", enabled: true, markets: ["IN"], languages: ["en"], supportsCitations: true, locationSupport: "city" }
const plan: MeasurementPlan = { runId: "r", organizationId: "o", studyVersionId: "s", market: "IN", language: "en", targets: [target], unavailable: [], tasks: [task], cities: ["mumbai"] }

describe("gemini grounding connector", () => {
  it("sends Google Search grounding and the city as latLng, using the injected fetch", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({
      modelVersion: "gemini-2.5-flash",
      candidates: [{
        finishReason: "STOP",
        content: { parts: [{ text: "Harbor Gel is a good option." }] },
        groundingMetadata: { webSearchQueries: ["sunscreen mumbai"], groundingChunks: [{ web: { uri: "https://example.com/h", title: "Harbor" } }] },
      }],
      usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 8 },
    }), { status: 200 }))
    const connector = createGeminiConnector({ apiKey: "test-key-not-real", model: "gemini-2.5-flash", fetchImpl })
    expect(connector.locationSupport).toBe("city")
    const observation = await connector.collect({ plan, target, task, budget: createRequestBudget(CONNECTOR_LIMITS) })
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent")
    expect((init?.headers as Record<string, string>)["x-goog-api-key"]).toBe("test-key-not-real")
    expect(JSON.parse(init?.body as string)).toEqual(geminiBody(task, "IN", CONNECTOR_LIMITS.maxOutputTokens))
    expect(JSON.parse(init?.body as string).toolConfig.retrievalConfig.latLng).toEqual({ latitude: 19.076, longitude: 72.8777 })
    expect(observation).toMatchObject({ city: "mumbai", answerText: "Harbor Gel is a good option.", usage: { inputTokens: 12, outputTokens: 8, searchCalls: 1 } })
  })
})
