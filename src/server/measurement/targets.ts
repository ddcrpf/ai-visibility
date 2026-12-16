import { createAnthropicConnector } from "./connectors/anthropic"
import { createApifyChatGptConnector, createApifyGoogleConnector, DEFAULT_APIFY_CHATGPT_ACTOR, DEFAULT_APIFY_GOOGLE_ACTOR } from "./connectors/apify"
import { createBrightDataChatGptConnector } from "./connectors/brightdata-chatgpt"
import { createBrightDataGoogleConnector } from "./connectors/brightdata-google"
import { createGeminiConnector } from "./connectors/gemini"
import { createOpenAIConnector } from "./connectors/openai"
import type { CollectionInput, MeasurementConnector, MeasurementObservation, MeasurementTarget } from "./contracts"
import { connectorsEnabled } from "./worker/connector-dispatch"

const FAKE_TARGET_KEY = "fake-web"
const MARKETS = ["US", "IN", "GB"] as const
const LANGUAGES = ["en"] as const

type Env = Partial<Record<string, string | undefined>>

function fakeEnabled(env: Env): boolean {
  return env.APP_FAKE_CONNECTORS === "true" && env.NODE_ENV !== "production"
}

const OPENAI_KEY = "openai-web-search"
const ANTHROPIC_KEY = "anthropic-web-search"
export const GOOGLE_AIO_KEY = "google-ai-overview"
export const CHATGPT_KEY = "chatgpt-consumer"

function openAIConfig(env: Env): { apiKey: string; model: string } | null {
  const apiKey = env.OPENAI_API_KEY
  const model = env.APP_OPENAI_MODEL
  return apiKey && model ? { apiKey, model } : null
}

function openAITarget(env: Env, switchedOn: boolean): MeasurementTarget {
  const config = openAIConfig(env)
  return {
    ...target(OPENAI_KEY, OPENAI_KEY, config?.model ?? null, switchedOn && config !== null),
    // v2 sends the task's city as the web-search user location; v1 sent no location, so the two never compare.
    // v3 also records links written into the answer as citations and strips utm_* params from citation URLs.
    // v4 sends the market's country when the task has no city; v3 sent no location and got answers for a US buyer.
    connectorVersion: "openai-responses-v4",
    locationSupport: "city",
    markets: ["US", "IN", "DE", "GB"],
    languages: ["en", "hi", "de", "es"],
  }
}

function anthropicConfig(env: Env): { apiKey: string; model: string } | null {
  const apiKey = env.ANTHROPIC_API_KEY
  const model = env.APP_ANTHROPIC_MODEL
  return apiKey && model ? { apiKey, model } : null
}

function anthropicTarget(env: Env, switchedOn: boolean): MeasurementTarget {
  const config = anthropicConfig(env)
  return {
    ...target(ANTHROPIC_KEY, ANTHROPIC_KEY, config?.model ?? null, switchedOn && config !== null),
    // v2 sends the task's city as the web-search user location; v1 sent no location.
    // v3 also records links written into the answer as citations and strips utm_* params from citation URLs.
    // v4 gives each search-loop turn the whole output ceiling; v3 answers were cut off mid-sentence.
    // v5 sends the market's country (search location and system note) when the task has no city.
    connectorVersion: "anthropic-messages-v5",
    locationSupport: "city",
    markets: ["US", "IN", "DE", "GB"],
    languages: ["en", "hi", "de", "es"],
  }
}

/** Off unless switched on: it is a paid vendor, and one search can take over a minute. */
function brightDataConfig(env: Env): { apiToken: string; zone: string } | null {
  const apiToken = env.BRIGHTDATA_API_TOKEN
  const zone = env.BRIGHTDATA_SERP_ZONE
  return env.APP_ENABLE_GOOGLE_AIO === "true" && apiToken && zone ? { apiToken, zone } : null
}

/** Consumer Google results bought from Bright Data; no model is ours to choose, and only India in English is tested. */
function googleAioTarget(switchedOn: boolean): MeasurementTarget {
  return {
    key: GOOGLE_AIO_KEY, connectorId: "brightdata-google-aio", connectorVersion: "brightdata-serp-v1",
    sourceClass: "licensed-feed", model: null, enabled: switchedOn, locationSupport: "city",
    markets: ["IN"], languages: ["en"], supportsCitations: true,
  }
}

/** Off unless switched on: a paid vendor, and one answer takes minutes. */
function chatGptConfig(env: Env): { apiToken: string; datasetId: string } | null {
  const apiToken = env.BRIGHTDATA_API_TOKEN
  const datasetId = env.BRIGHTDATA_CHATGPT_DATASET_ID
  return env.APP_ENABLE_CHATGPT_VENDOR === "true" && apiToken && datasetId ? { apiToken, datasetId } : null
}

/** The consumer ChatGPT page captured by Bright Data; country only, so it is planned without cities. */
function chatGptTarget(switchedOn: boolean): MeasurementTarget {
  return {
    key: CHATGPT_KEY, connectorId: "brightdata-chatgpt", connectorVersion: "brightdata-chatgpt-v1",
    sourceClass: "licensed-feed", model: null, enabled: switchedOn, locationSupport: "country",
    markets: ["IN"], languages: ["en"], supportsCitations: true,
  }
}

const GEMINI_KEY = "gemini-google-search"
export const APIFY_GOOGLE_KEY = "apify-google-aio"
export const APIFY_CHATGPT_KEY = "apify-chatgpt"

function geminiConfig(env: Env): { apiKey: string; model: string } | null {
  const apiKey = env.GEMINI_API_KEY
  const model = env.APP_GEMINI_MODEL
  return apiKey && model ? { apiKey, model } : null
}

function geminiTarget(env: Env, switchedOn: boolean): MeasurementTarget {
  const config = geminiConfig(env)
  return {
    ...target(GEMINI_KEY, GEMINI_KEY, config?.model ?? null, switchedOn && config !== null),
    connectorVersion: "gemini-grounding-v1",
    locationSupport: "city",
    markets: ["US", "IN", "DE", "GB"],
    languages: ["en", "hi", "de", "es"],
  }
}

/** Off unless switched on. City-level Google AI Overviews via an Apify actor that accepts a location. */
function apifyGoogleConfig(env: Env): { apiToken: string; actorId: string } | null {
  const apiToken = env.APIFY_TOKEN
  if (env.APP_ENABLE_APIFY !== "true" || !apiToken) return null
  return { apiToken, actorId: env.APIFY_GOOGLE_ACTOR || DEFAULT_APIFY_GOOGLE_ACTOR }
}

function apifyChatGptConfig(env: Env): { apiToken: string; actorId: string } | null {
  const apiToken = env.APIFY_TOKEN
  if (env.APP_ENABLE_APIFY !== "true" || !apiToken) return null
  return { apiToken, actorId: env.APIFY_CHATGPT_ACTOR || DEFAULT_APIFY_CHATGPT_ACTOR }
}

function target(key: string, connectorId: string, model: string | null, enabled: boolean): MeasurementTarget {
  return {
    key, connectorId, connectorVersion: "1", sourceClass: "provider-api", model, enabled,
    markets: MARKETS, languages: LANGUAGES, supportsCitations: true,
  }
}

/**
 * Provider targets are enabled only when configured and the connector kill switch is on, so the form never offers a
 * target the worker refuses. The fake target exists only where fake connectors are enabled.
 */
export function TARGET_REGISTRY(env: Env = process.env): MeasurementTarget[] {
  const switchedOn = connectorsEnabled(env)
  // Vendor targets are listed only when switched on, so plans made without them do not record them as unavailable.
  const providers = [
    openAITarget(env, switchedOn), anthropicTarget(env, switchedOn), geminiTarget(env, switchedOn),
    ...(brightDataConfig(env) ? [googleAioTarget(switchedOn)] : []), ...(chatGptConfig(env) ? [chatGptTarget(switchedOn)] : []),
    ...(apifyGoogleConfig(env) ? [{
      key: APIFY_GOOGLE_KEY, connectorId: APIFY_GOOGLE_KEY, connectorVersion: "apify-google-v1",
      sourceClass: "licensed-feed" as const, model: null, enabled: switchedOn, locationSupport: "city" as const,
      markets: ["IN", "US"], languages: ["en"], supportsCitations: true,
    }] : []),
    ...(apifyChatGptConfig(env) ? [{
      key: APIFY_CHATGPT_KEY, connectorId: APIFY_CHATGPT_KEY, connectorVersion: "apify-chatgpt-v1",
      sourceClass: "licensed-feed" as const, model: null, enabled: switchedOn, locationSupport: "country" as const,
      markets: ["IN", "US"], languages: ["en"], supportsCitations: true,
    }] : []),
  ]
  if (!fakeEnabled(env)) return providers
  return [...providers, { ...target(FAKE_TARGET_KEY, FAKE_TARGET_KEY, null, true), connectorVersion: "fake-1" }]
}

const fakeWebConnector: MeasurementConnector = {
  id: FAKE_TARGET_KEY,
  locationSupport: "city",
  async collect({ plan, target: frozen, task, budget }: CollectionInput): Promise<MeasurementObservation> {
    budget?.admitRequest()
    return {
      taskKey: task.key, targetKey: frozen.key, connectorId: frozen.connectorId,
      connectorVersion: frozen.connectorVersion, sourceClass: frozen.sourceClass, model: frozen.model,
      market: plan.market, language: plan.language, ...(task.city === undefined ? {} : { city: task.city }),
      answerText: `Fake answer for: ${task.questionText}${task.city === undefined ? "" : ` (city: ${task.city})`}`,
      citations: [{ url: "https://example.com/", title: "Example" }],
      usage: { inputTokens: 0, outputTokens: 0, searchCalls: 0 },
      providerRequestId: null, collectedAt: new Date().toISOString(),
    }
  },
}

export function connectorFor(targetKey: string, env: Env = process.env): MeasurementConnector | null {
  if (targetKey === FAKE_TARGET_KEY && fakeEnabled(env)) return fakeWebConnector
  const rawDir = env.APP_RAW_RESPONSE_DIR || undefined
  const openai = openAIConfig(env)
  if (targetKey === OPENAI_KEY && openai) return createOpenAIConnector({ ...openai, rawDir })
  const anthropic = anthropicConfig(env)
  if (targetKey === ANTHROPIC_KEY && anthropic) return createAnthropicConnector({ ...anthropic, rawDir })
  const brightData = brightDataConfig(env)
  if (targetKey === GOOGLE_AIO_KEY && brightData) return createBrightDataGoogleConnector({ ...brightData, rawDir })
  const chatGpt = chatGptConfig(env)
  if (targetKey === CHATGPT_KEY && chatGpt) return createBrightDataChatGptConnector({ ...chatGpt, rawDir })
  const gemini = geminiConfig(env)
  if (targetKey === GEMINI_KEY && gemini) return createGeminiConnector({ ...gemini, rawDir })
  const apifyGoogle = apifyGoogleConfig(env)
  if (targetKey === APIFY_GOOGLE_KEY && apifyGoogle) {
    return createApifyGoogleConnector({ apiToken: apifyGoogle.apiToken, actorId: apifyGoogle.actorId, locationInput: env.APIFY_GOOGLE_LOCATION_INPUT, rawDir })
  }
  const apifyChat = apifyChatGptConfig(env)
  if (targetKey === APIFY_CHATGPT_KEY && apifyChat) return createApifyChatGptConnector({ apiToken: apifyChat.apiToken, actorId: apifyChat.actorId, rawDir })
  return null
}
