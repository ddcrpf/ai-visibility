import { describe, expect, it, vi } from "vitest"

import {
  APIFY_ACTOR_WITHOUT_LOCATION, chatGptActorInput, createApifyChatGptConnector, createApifyGoogleConnector,
  googleActorInput, googleUule, runSyncDatasetUrl,
} from "@/server/measurement/connectors/apify"
import { ConnectorFailure } from "@/server/measurement/connector-error"
import type { FrozenTarget, MeasurementPlan, MeasurementTask } from "@/server/measurement/contracts"
import { createRequestBudget, CONNECTOR_LIMITS } from "@/server/measurement/worker/connector-dispatch"

const task: MeasurementTask = { key: "k", targetKey: "apify-google-aio", questionId: "q", questionText: "Which sunscreen in Mumbai?", repetition: 1, city: "mumbai" }
const plan: MeasurementPlan = { runId: "r", organizationId: "o", studyVersionId: "s", market: "IN", language: "en", targets: [], unavailable: [], tasks: [task], cities: ["mumbai"] }
const googleTarget: FrozenTarget = { key: "apify-google-aio", connectorId: "apify-google-aio", connectorVersion: "apify-google-v1", sourceClass: "licensed-feed", model: null, enabled: true, markets: ["IN"], languages: ["en"], supportsCitations: true, locationSupport: "city" }
const chatTarget: FrozenTarget = { ...googleTarget, key: "apify-chatgpt", connectorId: "apify-chatgpt", locationSupport: "country" }

function budget() {
  return createRequestBudget(CONNECTOR_LIMITS)
}

describe("apify collectors", () => {
  it("encodes a city as a Google UULE and refuses the actor that has no location input", () => {
    expect(googleUule("Mumbai,Maharashtra,India")).toBe("w+CAIQICIYTXVtYmFpLE1haGFyYXNodHJhLEluZGlh")
    expect(() => googleActorInput(APIFY_ACTOR_WITHOUT_LOCATION, task, "IN", "en", "uule")).toThrow(ConnectorFailure)
  })

  it("sends locationUule, gl and hl, and the AI Overview add-on, for the default actor", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response(JSON.stringify([{
      aiOverview: { content: "Harbor Gel is a good option.", sources: [{ url: "https://example.com/harbor", title: "Harbor" }] },
    }]), { status: 201 }))
    const connector = createApifyGoogleConnector({ apiToken: "test-token-not-real", actorId: "apify/google-search-scraper", fetchImpl })
    expect(connector.locationSupport).toBe("city")
    const observation = await connector.collect({ plan, target: googleTarget, task, budget: budget() })
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe(runSyncDatasetUrl("apify/google-search-scraper"))
    expect(String(url)).toContain("maxItems=1")
    expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer test-token-not-real")
    expect(JSON.parse(init?.body as string)).toEqual({
      queries: task.questionText, maxPagesPerQuery: 1, countryCode: "in", languageCode: "en",
      aiOverview: { scrapeFullAiOverview: true },
      locationUule: googleUule("Mumbai,Maharashtra,India"),
    })
    expect(observation).toMatchObject({ city: "mumbai", answerText: "Harbor Gel is a good option.", usage: { searchCalls: 1 } })
  })

  it("sends a city name in location for an alternate actor, and does not call the network for a forbidden actor", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response(JSON.stringify([{
      ai_overview: { text_blocks: [{ snippet: "Northstar is a solid pick." }], references: [] },
    }]), { status: 201 }))
    const connector = createApifyGoogleConnector({
      apiToken: "t", actorId: "subimpact/google-serp-ai-overviews", fetchImpl,
    })
    await connector.collect({ plan, target: googleTarget, task, budget: budget() })
    expect(JSON.parse(fetchImpl.mock.calls[0][1]?.body as string)).toEqual({
      queries: [task.questionText], gl: "in", hl: "en", location: "Mumbai, Maharashtra",
    })
    const forbidden = createApifyGoogleConnector({ apiToken: "t", actorId: APIFY_ACTOR_WITHOUT_LOCATION, fetchImpl })
    await expect(forbidden.collect({ plan, target: googleTarget, task, budget: budget() })).rejects.toBeInstanceOf(ConnectorFailure)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it("sends ChatGPT only a country code and still records the prompt's city", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response(JSON.stringify([{
      text: "Harbor is my top pick.", sources: [{ url: "https://example.com/a", title: "A" }],
    }]), { status: 201 }))
    const connector = createApifyChatGptConnector({ apiToken: "t", actorId: "apify/chatgpt-search-scraper", fetchImpl })
    expect(connector.locationSupport).toBe("country")
    const chatTask = { ...task, targetKey: "apify-chatgpt" }
    const observation = await connector.collect({ plan, target: chatTarget, task: chatTask, budget: budget() })
    const body = JSON.parse(fetchImpl.mock.calls[0][1]?.body as string)
    expect(body).toEqual(chatGptActorInput(chatTask, "IN"))
    expect(body).not.toHaveProperty("location")
    expect(body).not.toHaveProperty("locationUule")
    expect(observation).toMatchObject({ city: "mumbai", answerText: "Harbor is my top pick." })
  })
})
