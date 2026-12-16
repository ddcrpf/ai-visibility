import { ConnectorFailure } from "../connector-error"
import { approximateLocation, countryLocation } from "../cities"
import type { CollectionInput, CollectionLimits, MeasurementConnector, MeasurementObservation, MeasurementTask } from "../contracts"
import { postJson } from "./http"
import { collectCitations, joinText, records, tokenCount } from "./json-guards"
import { keepRaw } from "./raw-store"

const MESSAGES_URL = "https://api.anthropic.com/v1/messages"
const API_VERSION = "2023-06-01"
const DEFAULT_TIMEOUT_MS = 60_000

export const ANTHROPIC_WEB_SEARCH_TOOL = "web_search_20250305"

interface AnthropicConfig {
  apiKey: string
  model: string
  fetchImpl?: typeof fetch
  timeoutMs?: number
  rawDir?: string
}

function textBlocks(json: unknown): Record<string, unknown>[] {
  return records((json as { content?: unknown } | null)?.content).filter((block) => block.type === "text")
}

function extractCitations(blocks: Record<string, unknown>[], answerText: string) {
  const notes = blocks.flatMap((block) => records(block.citations))
  return collectCitations(notes.filter((note) => note.type === "web_search_result_location"), answerText)
}

function usageFrom(json: unknown) {
  const field = (json as {
    usage?: { input_tokens?: unknown; output_tokens?: unknown; server_tool_use?: { web_search_requests?: unknown } }
  } | null)?.usage
  return {
    inputTokens: tokenCount(field?.input_tokens),
    outputTokens: tokenCount(field?.output_tokens),
    searchCalls: tokenCount(field?.server_tool_use?.web_search_requests),
  }
}

/**
 * max_tokens applies to each sampling turn of the search loop. Splitting the ceiling across turns cut every final answer
 * mid-sentence (observed 2026-11-01), so each turn gets the whole ceiling and the dispatcher enforces the total.
 * A turn that still hits it, or a paused loop, is an incomplete answer and must never be scored.
 */
function assertComplete(json: unknown): void {
  const stopReason = (json as { stop_reason?: unknown } | null)?.stop_reason
  if (stopReason === "max_tokens" || stopReason === "pause_turn") {
    throw new ConnectorFailure("budget-exhausted", `Answer incomplete: ${stopReason}`)
  }
}

/**
 * Messages API web search tool. user_location { type: "approximate", city, region, country, timezone } localizes
 * results: https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool (checked 2026-11-01).
 */
export function webSearchTool(task: MeasurementTask, limits: CollectionLimits, market: string) {
  const tool = { type: ANTHROPIC_WEB_SEARCH_TOOL, name: "web_search", max_uses: limits.maxSearchCalls }
  return { ...tool, user_location: task.city === undefined ? countryLocation(market) : approximateLocation(task.city) }
}

/**
 * user_location only localizes search results; the model itself is not told where the user is and asks instead of
 * searching (observed 2026-11-01). A system prompt gives it the location a consumer app would infer from the device.
 */
export function locationSystemPrompt(task: MeasurementTask, market: string): string {
  if (task.city === undefined) return `The user is located in ${new Intl.DisplayNames(["en"], { type: "region" }).of(market)}.`
  const { city, region } = approximateLocation(task.city)
  return `The user is located in ${city}, ${region}, India.`
}

export function createAnthropicConnector(config: AnthropicConfig): MeasurementConnector {
  const fetchImpl = config.fetchImpl ?? fetch
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS

  return {
    id: "anthropic-web-search",
    locationSupport: "city",
    async collect({ plan, target, task, budget }: CollectionInput): Promise<MeasurementObservation> {
      if (!budget) throw new ConnectorFailure("policy-denied")
      budget.admitRequest()
      const { json, headers } = await postJson(fetchImpl, MESSAGES_URL, {
        headers: { "x-api-key": config.apiKey, "anthropic-version": API_VERSION },
        body: {
          // The frozen plan's model is the one recorded, so it must be the one sent.
          model: target.model ?? config.model,
          max_tokens: budget.limits.maxOutputTokens,
          system: locationSystemPrompt(task, plan.market),
          messages: [{ role: "user", content: task.questionText }],
          tools: [webSearchTool(task, budget.limits, plan.market)],
        },
        timeoutMs,
      })
      const usage = usageFrom(json)
      budget.recordUsage(usage)
      assertComplete(json)
      keepRaw(config.rawDir, task.key, json)
      const blocks = textBlocks(json)
      const answerText = joinText(blocks)
      return {
        taskKey: task.key, targetKey: target.key, connectorId: target.connectorId,
        connectorVersion: target.connectorVersion, sourceClass: target.sourceClass, model: target.model,
        returnedModel: typeof (json as { model?: unknown } | null)?.model === "string" ? (json as { model: string }).model : null,
        market: plan.market, language: plan.language, ...(task.city === undefined ? {} : { city: task.city }),
        answerText, citations: extractCitations(blocks, answerText), usage,
        providerRequestId: headers.get("request-id"), collectedAt: new Date().toISOString(),
      }
    },
  }
}
