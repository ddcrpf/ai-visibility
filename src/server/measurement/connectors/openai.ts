import { ConnectorFailure } from "../connector-error"
import { approximateLocation, countryLocation } from "../cities"
import type { CollectionInput, MeasurementConnector, MeasurementObservation, MeasurementTask } from "../contracts"
import { postJson } from "./http"
import { collectCitations, joinText, records, tokenCount } from "./json-guards"
import { keepRaw } from "./raw-store"

const RESPONSES_URL = "https://api.openai.com/v1/responses"
const DEFAULT_TIMEOUT_MS = 60_000

interface OpenAIConfig {
  apiKey: string
  model: string
  fetchImpl?: typeof fetch
  timeoutMs?: number
  rawDir?: string
}

function outputTexts(json: unknown): Record<string, unknown>[] {
  const output = records((json as { output?: unknown } | null)?.output)
  return output.flatMap((item) => records(item.content)).filter((part) => part.type === "output_text")
}

function extractCitations(parts: Record<string, unknown>[], answerText: string) {
  const notes = parts.flatMap((part) => records(part.annotations)).filter((note) => note.type === "url_citation")
  return collectCitations(notes, answerText)
}

function countSearchCalls(json: unknown): number {
  // A call the max_tool_calls limit stopped stays in the output as "searching"; only finished calls were made.
  return records((json as { output?: unknown } | null)?.output)
    .filter((item) => item.type === "web_search_call" && item.status === "completed").length
}

/** A response cut off by max_output_tokens or max_tool_calls is status "incomplete" and must never be scored. */
function assertComplete(json: unknown): void {
  const response = json as { status?: unknown; incomplete_details?: { reason?: unknown } } | null
  if (response?.status === "incomplete") {
    throw new ConnectorFailure("budget-exhausted", `Answer incomplete: ${String(response.incomplete_details?.reason ?? "unknown")}`)
  }
}

/**
 * Responses API web_search tool. user_location { type: "approximate", country, city, region, timezone } localizes
 * results: https://developers.openai.com/api/docs/guides/tools-web-search (checked 2026-11-01).
 */
export function webSearchTool(task: MeasurementTask, market: string) {
  return { type: "web_search", user_location: task.city === undefined ? countryLocation(market) : approximateLocation(task.city) }
}

export function createOpenAIConnector(config: OpenAIConfig): MeasurementConnector {
  const fetchImpl = config.fetchImpl ?? fetch
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS

  return {
    id: "openai-web-search",
    locationSupport: "city",
    async collect({ plan, target, task, budget }: CollectionInput): Promise<MeasurementObservation> {
      if (!budget) throw new ConnectorFailure("policy-denied")
      budget.admitRequest()
      const { json, headers } = await postJson(fetchImpl, RESPONSES_URL, {
        headers: { Authorization: `Bearer ${config.apiKey}` },
        body: {
          // The frozen plan's model is the one recorded, so it must be the one sent.
          model: target.model ?? config.model,
          input: task.questionText,
          tools: [webSearchTool(task, plan.market)],
          max_output_tokens: budget.limits.maxOutputTokens,
          max_tool_calls: budget.limits.maxSearchCalls,
          store: false,
        },
        timeoutMs,
      })
      const usageField = (json as { usage?: { input_tokens?: unknown; output_tokens?: unknown } } | null)?.usage
      const usage = {
        inputTokens: tokenCount(usageField?.input_tokens),
        outputTokens: tokenCount(usageField?.output_tokens),
        searchCalls: countSearchCalls(json),
      }
      budget.recordUsage(usage)
      assertComplete(json)
      keepRaw(config.rawDir, task.key, json)
      const parts = outputTexts(json)
      const answerText = joinText(parts)
      return {
        taskKey: task.key, targetKey: target.key, connectorId: target.connectorId,
        connectorVersion: target.connectorVersion, sourceClass: target.sourceClass, model: target.model,
        returnedModel: typeof (json as { model?: unknown } | null)?.model === "string" ? (json as { model: string }).model : null,
        market: plan.market, language: plan.language, ...(task.city === undefined ? {} : { city: task.city }),
        answerText, citations: extractCitations(parts, answerText), usage,
        providerRequestId: headers.get("x-request-id"), collectedAt: new Date().toISOString(),
      }
    },
  }
}
