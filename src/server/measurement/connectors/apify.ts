import { canonicalPlace, cityById } from "../cities"
import { ConnectorFailure } from "../connector-error"
import { NO_ANSWER_SHOWN, type CollectionInput, type MeasurementConnector, type MeasurementObservation, type MeasurementTask } from "../contracts"
import { postJson } from "./http"
import { collectCitations, records } from "./json-guards"
import { keepRaw } from "./raw-store"

const DEFAULT_TIMEOUT_MS = 240_000

/** This actor's input schema has no location field, so it cannot place a search in a city. */
export const APIFY_ACTOR_WITHOUT_LOCATION = "apify/google-ai-overviews-scraper"
export const DEFAULT_APIFY_GOOGLE_ACTOR = "apify/google-search-scraper"
export const DEFAULT_APIFY_CHATGPT_ACTOR = "apify/chatgpt-search-scraper"

export type GoogleLocationInput = "uule" | "city-name"

const LOCATION_INPUT: Readonly<Record<string, GoogleLocationInput>> = {
  "apify/google-search-scraper": "uule",
  "subimpact/google-serp-ai-overviews": "city-name",
}

/**
 * Google's UULE for a canonical place name. Length character plus standard base64.
 * Apify's google-search-scraper passes this string through as the `uule` query parameter.
 */
export function googleUule(canonicalName: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
  const lengthChar = alphabet[canonicalName.length]
  if (!lengthChar) throw new Error("Place name is too long to encode as a UULE")
  return `w+CAIQICI${lengthChar}${Buffer.from(canonicalName, "utf8").toString("base64")}`
}

export function assertActorAllowsLocation(actorId: string): void {
  if (actorId === APIFY_ACTOR_WITHOUT_LOCATION) {
    throw new ConnectorFailure(
      "policy-denied",
      `${APIFY_ACTOR_WITHOUT_LOCATION} has no location input. Use ${DEFAULT_APIFY_GOOGLE_ACTOR} (locationUule) or set APIFY_GOOGLE_ACTOR.`,
    )
  }
}

export function googleLocationMode(actorId: string, override?: string): GoogleLocationInput {
  assertActorAllowsLocation(actorId)
  if (override === "uule" || override === "city-name") return override
  return LOCATION_INPUT[actorId] ?? "uule"
}

export function runSyncDatasetUrl(actorId: string): string {
  const id = encodeURIComponent(actorId.replaceAll("/", "~"))
  return `https://api.apify.com/v2/acts/${id}/run-sync-get-dataset-items?timeout=240&maxItems=1&format=json`
}

function cityLabel(cityId: string): string {
  const city = cityById(cityId)
  if (!city) throw new Error(`Unknown city: ${cityId}`)
  return city.name === city.region ? city.name : `${city.name}, ${city.region}`
}

/**
 * Official actor: locationUule (city), countryCode (gl) and languageCode (hl), plus the AI Overview add-on.
 * subimpact/google-serp-ai-overviews: a city name in `location`, plus gl/hl. queries is an array there.
 */
export function googleActorInput(actorId: string, task: MeasurementTask, market: string, language: string, mode: GoogleLocationInput) {
  assertActorAllowsLocation(actorId)
  if (mode === "city-name") {
    return {
      queries: [task.questionText],
      gl: market.toLowerCase(),
      hl: language,
      ...(task.city === undefined ? {} : { location: cityLabel(task.city) }),
    }
  }
  return {
    queries: task.questionText,
    maxPagesPerQuery: 1,
    countryCode: market.toLowerCase(),
    languageCode: language,
    aiOverview: { scrapeFullAiOverview: true },
    ...(task.city === undefined ? {} : { locationUule: googleUule(canonicalPlace(task.city)) }),
  }
}

/** countryCode only. The actor schema has no city field. A city in the question is not sent as a location. */
export function chatGptActorInput(task: MeasurementTask, market: string) {
  return { queries: task.questionText, countryCode: market.toLowerCase() }
}

function linesOf(block: Record<string, unknown>): string[] {
  if (typeof block.snippet === "string" && block.snippet.trim()) return [block.snippet.trim()]
  if (typeof block.text === "string" && block.text.trim()) return [block.text.trim()]
  return records(block.list).flatMap((item) => linesOf(item))
}

function overviewOf(item: Record<string, unknown>): Record<string, unknown> | null {
  const value = item.aiOverview ?? item.ai_overview
  if (typeof value === "string") return { content: value }
  if (typeof value === "object" && value !== null) return value as Record<string, unknown>
  return null
}

/** Official actor uses aiOverview.content; the city-name actor uses ai_overview.text_blocks. */
export function googleAnswerFromItem(item: Record<string, unknown>): { answerText: string; citations: ReturnType<typeof collectCitations> } {
  const overview = overviewOf(item)
  if (!overview) return { answerText: NO_ANSWER_SHOWN, citations: [] }
  const content = typeof overview.content === "string" ? overview.content.trim() : ""
  const blocks = records(overview.text_blocks).flatMap((block) => linesOf(block))
  const answerText = content || blocks.join("\n") || NO_ANSWER_SHOWN
  const notes = [...records(overview.sources), ...records(overview.references)].map((note) => ({
    url: note.url ?? note.link, title: note.title,
  }))
  return { answerText, citations: collectCitations(notes, answerText === NO_ANSWER_SHOWN ? "" : answerText) }
}

export function chatGptAnswerFromItem(item: Record<string, unknown>): { answerText: string; citations: ReturnType<typeof collectCitations> } {
  const answerText = typeof item.text === "string" ? item.text.trim() : ""
  if (!answerText) throw new Error("Apify ChatGPT item has no answer text")
  const notes = records(item.sources).map((source) => ({ url: source.url, title: source.title }))
  return { answerText, citations: collectCitations(notes, answerText) }
}

interface ApifyConfig {
  apiToken: string
  actorId: string
  /** "uule" or "city-name". Unset uses the actor's default. */
  locationInput?: string
  fetchImpl?: typeof fetch
  timeoutMs?: number
  rawDir?: string
}

function firstItem(json: unknown): Record<string, unknown> {
  const items = Array.isArray(json) ? json : records((json as { items?: unknown } | null)?.items)
  const item = records(items)[0]
  if (!item) throw new Error("Apify returned no dataset items")
  return item
}

async function runActor(config: ApifyConfig, body: unknown, budget: CollectionInput["budget"]): Promise<{ item: Record<string, unknown>; requestId: string | null }> {
  if (!budget) throw new ConnectorFailure("policy-denied")
  assertActorAllowsLocation(config.actorId)
  budget.admitRequest()
  const fetchImpl = config.fetchImpl ?? fetch
  const { json, headers } = await postJson(fetchImpl, runSyncDatasetUrl(config.actorId), {
    headers: { Authorization: `Bearer ${config.apiToken}` },
    body,
    timeoutMs: config.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  })
  budget.recordUsage({ searchCalls: 1 })
  return { item: firstItem(json), requestId: headers.get("x-apify-request-id") }
}

function observation(
  input: CollectionInput, answerText: string, citations: MeasurementObservation["citations"], requestId: string | null,
): MeasurementObservation {
  const { plan, target, task } = input
  return {
    taskKey: task.key, targetKey: target.key, connectorId: target.connectorId, connectorVersion: target.connectorVersion,
    sourceClass: target.sourceClass, model: target.model, returnedModel: null,
    market: plan.market, language: plan.language, ...(task.city === undefined ? {} : { city: task.city }),
    answerText, citations, usage: { inputTokens: 0, outputTokens: 0, searchCalls: 1 },
    providerRequestId: requestId, collectedAt: new Date().toISOString(),
  }
}

/** Google AI Overviews through an Apify actor that accepts a city. Optional; needs APIFY_TOKEN. */
export function createApifyGoogleConnector(config: ApifyConfig): MeasurementConnector {
  return {
    id: "apify-google-aio",
    locationSupport: "city",
    async collect(input: CollectionInput): Promise<MeasurementObservation> {
      const mode = googleLocationMode(config.actorId, config.locationInput)
      const body = googleActorInput(config.actorId, input.task, input.plan.market, input.plan.language, mode)
      const { item, requestId } = await runActor(config, body, input.budget)
      keepRaw(config.rawDir, input.task.key, item)
      const parsed = googleAnswerFromItem(item)
      return observation(input, parsed.answerText, parsed.citations, requestId)
    },
  }
}

/**
 * Consumer ChatGPT through Apify. countryCode only: the actor cannot target a city.
 * The task city, when present, is the city named in the question and is stored on the result.
 */
export function createApifyChatGptConnector(config: ApifyConfig): MeasurementConnector {
  return {
    id: "apify-chatgpt",
    locationSupport: "country",
    async collect(input: CollectionInput): Promise<MeasurementObservation> {
      const body = chatGptActorInput(input.task, input.plan.market)
      const { item, requestId } = await runActor(config, body, input.budget)
      keepRaw(config.rawDir, input.task.key, item)
      const parsed = chatGptAnswerFromItem(item)
      return observation(input, parsed.answerText, parsed.citations, requestId)
    },
  }
}
