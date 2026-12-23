import { cityById } from "../cities"
import { ConnectorFailure } from "../connector-error"
import type { CollectionInput, MeasurementConnector, MeasurementObservation, MeasurementTask } from "../contracts"
import { postJson } from "./http"
import { collectCitations, records, tokenCount } from "./json-guards"
import { keepRaw } from "./raw-store"

const DEFAULT_TIMEOUT_MS = 60_000

interface GeminiConfig {
  apiKey: string
  model: string
  fetchImpl?: typeof fetch
  timeoutMs?: number
  rawDir?: string
}

/** generateContent with Grounding with Google Search. Location is retrievalConfig.latLng (WGS84). */
export function geminiUrl(model: string): string {
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
}

export function geminiLatLng(task: MeasurementTask): { latitude: number; longitude: number } | null {
  if (task.city === undefined) return null
  const city = cityById(task.city)
  if (!city) throw new Error(`Unknown city: ${task.city}`)
  return { latitude: city.latitude, longitude: city.longitude }
}

function placeNote(task: MeasurementTask, market: string): string {
  if (task.city === undefined) return `The user is located in ${market}.`
  const city = cityById(task.city)
  return `The user is located in ${city?.name}, ${city?.region}.`
}

/** Documented shape: tools.googleSearch plus toolConfig.retrievalConfig.latLng for a city. */
export function geminiBody(task: MeasurementTask, market: string, maxOutputTokens: number) {
  const point = geminiLatLng(task)
  return {
    systemInstruction: { parts: [{ text: placeNote(task, market) }] },
    contents: [{ role: "user", parts: [{ text: task.questionText }] }],
    tools: [{ googleSearch: {} }],
    ...(point ? { toolConfig: { retrievalConfig: { latLng: point } } } : {}),
    generationConfig: { maxOutputTokens },
  }
}

function candidate(json: unknown): Record<string, unknown> | null {
  return records((json as { candidates?: unknown } | null)?.candidates)[0] ?? null
}

function answerParts(json: unknown): Record<string, unknown>[] {
  const content = candidate(json)?.content as { parts?: unknown } | undefined
  return records(content?.parts).filter((part) => typeof part.text === "string")
}

function grounding(json: unknown): Record<string, unknown> {
  const meta = candidate(json)?.groundingMetadata
  return typeof meta === "object" && meta !== null ? meta as Record<string, unknown> : {}
}

export function createGeminiConnector(config: GeminiConfig): MeasurementConnector {
  const fetchImpl = config.fetchImpl ?? fetch
  return {
    id: "gemini-google-search",
    locationSupport: "city",
    async collect({ plan, target, task, budget }: CollectionInput): Promise<MeasurementObservation> {
      if (!budget) throw new ConnectorFailure("policy-denied")
      budget.admitRequest()
      const { json, headers } = await postJson(fetchImpl, geminiUrl(target.model ?? config.model), {
        headers: { "x-goog-api-key": config.apiKey },
        body: geminiBody(task, plan.market, budget.limits.maxOutputTokens),
        timeoutMs: config.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      })
      const usageField = (json as { usageMetadata?: { promptTokenCount?: unknown; candidatesTokenCount?: unknown } } | null)?.usageMetadata
      const queries = grounding(json).webSearchQueries
      const chunks = records(grounding(json).groundingChunks)
      const searchCalls = Array.isArray(queries) && queries.length > 0 ? queries.length : chunks.length > 0 ? 1 : 0
      const usage = {
        inputTokens: tokenCount(usageField?.promptTokenCount),
        outputTokens: tokenCount(usageField?.candidatesTokenCount),
        searchCalls,
      }
      budget.recordUsage(usage)
      const finish = candidate(json)?.finishReason
      if (finish === "MAX_TOKENS") throw new ConnectorFailure("budget-exhausted", "Answer incomplete: MAX_TOKENS")
      keepRaw(config.rawDir, task.key, json)
      const parts = answerParts(json)
      const answerText = parts.map((part) => String(part.text)).join("")
      if (!answerText.trim()) throw new Error("Gemini returned no answer text")
      const notes = chunks.map((chunk) => {
        const web = chunk.web as { uri?: unknown; title?: unknown } | undefined
        return { url: web?.uri, title: web?.title }
      })
      const returned = (json as { modelVersion?: unknown } | null)?.modelVersion
      return {
        taskKey: task.key, targetKey: target.key, connectorId: target.connectorId,
        connectorVersion: target.connectorVersion, sourceClass: target.sourceClass, model: target.model,
        returnedModel: typeof returned === "string" ? returned : null,
        market: plan.market, language: plan.language, ...(task.city === undefined ? {} : { city: task.city }),
        answerText, citations: collectCitations(notes, answerText), usage,
        providerRequestId: headers.get("x-goog-request-id"), collectedAt: new Date().toISOString(),
      }
    },
  }
}
