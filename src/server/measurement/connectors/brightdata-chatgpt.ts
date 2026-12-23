import { ConnectorFailure } from "../connector-error"
import type { CollectionInput, MeasurementConnector, MeasurementObservation } from "../contracts"
import { getJson, postJson } from "./http"
import { collectCitations, records } from "./json-guards"
import { keepRaw } from "./raw-store"

const API = "https://api.brightdata.com/datasets/v3"
/** The one trial answer took about 3.5 minutes from request to download (2026-11-15). */
const DEFAULT_TIMEOUT_MS = 480_000
const DEFAULT_POLL_MS = 10_000
const CALL_TIMEOUT_MS = 60_000

interface BrightDataChatGptConfig {
  apiToken: string
  datasetId: string
  fetchImpl?: typeof fetch
  timeoutMs?: number
  pollMs?: number
  rawDir?: string
  sleep?: (ms: number) => Promise<void>
}

const text = (value: unknown) => (typeof value === "string" ? value : "")

/**
 * The consumer ChatGPT page as Bright Data's scraper captures it: logged out, a fresh session per question, from an
 * Indian address (country only; the vendor does not place the session in a city). Asynchronous mode: start the
 * capture, poll until it is ready, download it. Search is left to ChatGPT, as it is for a real user; whether it
 * searched is recorded.
 */
export function createBrightDataChatGptConnector(config: BrightDataChatGptConfig): MeasurementConnector {
  const fetchImpl = config.fetchImpl ?? fetch
  const headers = { authorization: `Bearer ${config.apiToken}` }
  const sleep = config.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))

  async function waitUntilReady(snapshotId: string, deadline: number): Promise<void> {
    for (;;) {
      const { json } = await getJson(fetchImpl, `${API}/progress/${snapshotId}`, { headers, timeoutMs: CALL_TIMEOUT_MS })
      const status = (json as { status?: unknown } | null)?.status
      if (status === "ready") return
      if (status === "failed") throw new Error("vendor capture failed")
      if (Date.now() + (config.pollMs ?? DEFAULT_POLL_MS) > deadline) throw new ConnectorFailure("timeout")
      await sleep(config.pollMs ?? DEFAULT_POLL_MS)
    }
  }

  return {
    id: "brightdata-chatgpt",
    // The vendor places the session in a country. A city on the task is the city named in the question, not a vendor geo target.
    locationSupport: "country",
    async collect({ plan, target, task, budget }: CollectionInput): Promise<MeasurementObservation> {
      if (!budget) throw new ConnectorFailure("policy-denied")
      budget.admitRequest()
      const deadline = Date.now() + (config.timeoutMs ?? DEFAULT_TIMEOUT_MS)
      const started = await postJson(fetchImpl, `${API}/trigger?dataset_id=${encodeURIComponent(config.datasetId)}&include_errors=true`, {
        headers, timeoutMs: CALL_TIMEOUT_MS,
        body: [{ url: "https://chatgpt.com/", prompt: task.questionText, country: plan.market, web_search: false }],
      })
      const snapshotId = text((started.json as { snapshot_id?: unknown } | null)?.snapshot_id)
      if (!snapshotId) throw new Error("vendor did not return a snapshot id")
      await waitUntilReady(snapshotId, deadline)
      const { json } = await getJson(fetchImpl, `${API}/snapshot/${snapshotId}?format=json`, { headers, timeoutMs: CALL_TIMEOUT_MS })
      const record = records(json)[0]
      if (!record) throw new Error("vendor capture is empty")
      if (record.error) throw new Error("vendor capture reported an error")
      const answerText = text(record.answer_text_markdown) || text(record.answer_text)
      if (!answerText.trim()) throw new Error("vendor capture has no answer")
      keepRaw(config.rawDir, task.key, record)
      const searched = record.web_search_triggered === true
      budget.recordUsage({ searchCalls: searched ? 1 : 0 })
      // Sources ChatGPT listed without citing them are in the raw record only.
      const cited = records(record.citations).filter((citation) => citation.cited !== false)
      return {
        taskKey: task.key, targetKey: target.key, connectorId: target.connectorId, connectorVersion: target.connectorVersion,
        sourceClass: target.sourceClass, model: target.model, returnedModel: text(record.model) || null,
        market: plan.market, language: plan.language, ...(task.city === undefined ? {} : { city: task.city }),
        answerText, citations: collectCitations(cited, answerText),
        usage: { inputTokens: 0, outputTokens: 0, searchCalls: searched ? 1 : 0 },
        adsShown: record.ads !== null && record.ads !== undefined,
        providerRequestId: snapshotId, collectedAt: new Date().toISOString(),
      }
    },
  }
}
