import { cityById } from "../cities"
import { ConnectorFailure } from "../connector-error"
import { NO_ANSWER_SHOWN, type CollectionInput, type MeasurementConnector, type MeasurementObservation, type MeasurementTask } from "../contracts"
import { postJson } from "./http"
import { collectCitations, records } from "./json-guards"
import { keepRaw } from "./raw-store"

const REQUEST_URL = "https://api.brightdata.com/request"
/** One search took up to 80 s in the 2026-11-15 trial. */
const DEFAULT_TIMEOUT_MS = 110_000
const CARD_MARKER = "Go to product viewer dialog for this item."

interface BrightDataGoogleConfig {
  apiToken: string
  zone: string
  fetchImpl?: typeof fetch
  timeoutMs?: number
  rawDir?: string
}

/** Google's canonical place name ("Chennai,Tamil Nadu,India"; "Delhi,India"), which the search takes as `uule`. */
function canonicalPlace(cityId: string): string {
  const city = cityById(cityId)
  if (!city) throw new Error(`Unknown city: ${cityId}`)
  return city.name === city.region ? `${city.name},India` : `${city.name},${city.region},India`
}

/**
 * brd_ai_overview=2 asks Bright Data to wait for the AI Overview; brd_json=html returns its parsed result plus the page:
 * https://docs.brightdata.com/scraping-automation/serp-api/query-parameters/google (checked 2026-11-15).
 */
export function searchUrl(task: MeasurementTask, market: string, language: string): string {
  const params = new URLSearchParams({
    q: task.questionText, gl: market.toLowerCase(), hl: language, brd_json: "html", brd_ai_overview: "2",
    ...(task.city === undefined ? {} : { uule: canonicalPlace(task.city) }),
  })
  return `https://www.google.com/search?${params}`
}

/**
 * Google appends the cited source's name to a sentence ("... clogging pores. Acme Glow +1"). Left in, a brand that
 * is only a source would count as named, so the text after the last sentence end is dropped when the block has links.
 * shortcut: misses a source name after a line with no end punctuation; parse the page's own markup if that shows up.
 */
function snippetOf(block: Record<string, unknown>): string {
  const snippet = typeof block.snippet === "string" ? block.snippet.trim() : ""
  return records(block.links).length > 0 ? snippet.replace(/([.!?:)"”])\s+[^.!?]{1,80}$/, "$1") : snippet
}

function blockLines(block: Record<string, unknown>, depth: number): string[] {
  const title = typeof block.title === "string" && block.title.trim() ? [`${"#".repeat(depth + 2)} ${block.title.trim()}`] : []
  const snippet = snippetOf(block)
  const own = snippet ? [depth > 0 ? `- ${snippet}` : snippet] : []
  return [...title, ...own, ...records(block.list).flatMap((item) => blockLines(item, depth + 1))]
}

const ENTITIES: Record<string, string> = { "&amp;": "&", "&nbsp;": " ", "&#39;": "'", "&quot;": "\"" }

/** Page text with every tag turned into "|", so a text node is whatever sits between two bars. */
function pageText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, "|")
    .replace(/&amp;|&nbsp;|&#39;|&quot;/g, (entity) => ENTITIES[entity])
    .replace(/\|[\s|]*/g, "|")
}

/** Where the snippet's opening words sit in the page text; tags and punctuation may split the words. */
function positionOf(snippet: string, text: string, from: number): number {
  const words = snippet.split(/[^A-Za-z0-9]+/).filter(Boolean).slice(0, 6)
  if (words.length < 3) return -1
  const found = new RegExp(words.join("[^A-Za-z0-9]+")).exec(text.slice(from))
  return found ? from + found.index : -1
}

/**
 * Bright Data's parsed AI Overview drops the product cards (name, price, shop) inside it, leaving "Top options
 * include:" with no names (seen 2026-11-15). The names are read from the page instead, and only between the
 * Overview's first parsed line and the last one found on the page, so a shopping strip elsewhere on the page is never credited to the Overview.
 */
export function productCards(html: string, snippets: readonly string[]): string[] {
  if (snippets.length < 2 || !html.includes(CARD_MARKER)) return []
  const text = pageText(html)
  const start = positionOf(snippets[0], text, 0)
  if (start < 0) return []
  const end = snippets.slice(1).reverse().map((snippet) => positionOf(snippet, text, start + 1)).find((position) => position > 0)
  if (end === undefined) return []
  const cards = /\|([^|₹]{3,120})\|₹[^|]*\|(?:[^|]*\|){0,6}?Go to product viewer dialog for this item\./g
  return [...new Set([...text.slice(start, end).matchAll(cards)].map((match) => match[1].trim()))]
}

/** The Overview as plain text: its paragraphs and lists in order, then the products it showed as cards. */
export function overviewText(overview: Record<string, unknown>, html: string): string {
  const blocks = records(overview.texts)
  const lines = blocks.flatMap((block) => blockLines(block, 0))
  const snippets = lines.filter((line) => !line.startsWith("#")).map((line) => line.replace(/^- /, ""))
  const cards = productCards(html, snippets)
  return [...lines, ...(cards.length > 0 ? ["## Products shown in the answer", ...cards.map((card) => `- ${card}`)] : [])].join("\n")
}

function assertSearchedFrom(task: MeasurementTask, json: Record<string, unknown>): void {
  if (task.city === undefined) return
  const location = (json.general as { location?: unknown } | undefined)?.location
  const name = cityById(task.city)?.name ?? ""
  if (typeof location !== "string" || !location.startsWith(name)) {
    throw new Error(`search ran from ${String(location)}, not ${name}`)
  }
}

/** Google AI Overviews through Bright Data's SERP API, searched from the task's city. */
export function createBrightDataGoogleConnector(config: BrightDataGoogleConfig): MeasurementConnector {
  const fetchImpl = config.fetchImpl ?? fetch
  return {
    id: "brightdata-google-aio",
    async collect({ plan, target, task, budget }: CollectionInput): Promise<MeasurementObservation> {
      if (!budget) throw new ConnectorFailure("policy-denied")
      budget.admitRequest()
      const { json, headers } = await postJson(fetchImpl, REQUEST_URL, {
        headers: { authorization: `Bearer ${config.apiToken}` },
        body: { zone: config.zone, url: searchUrl(task, plan.market, plan.language), format: "raw" },
        timeoutMs: config.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      })
      const page = (typeof json === "object" && json !== null ? json : {}) as Record<string, unknown>
      if (typeof page.general !== "object" || page.general === null) throw new Error("search result has no general block")
      assertSearchedFrom(task, page)
      budget.recordUsage({ searchCalls: 1 })
      keepRaw(config.rawDir, task.key, page)
      const overview = typeof page.ai_overview === "object" && page.ai_overview !== null ? page.ai_overview as Record<string, unknown> : null
      const answerText = overview ? overviewText(overview, typeof page.html === "string" ? page.html : "") : NO_ANSWER_SHOWN
      if (!answerText.trim()) throw new Error("AI Overview had no text")
      const references = overview ? records(overview.references).map((reference) => ({ url: reference.href, title: reference.title })) : []
      return {
        taskKey: task.key, targetKey: target.key, connectorId: target.connectorId, connectorVersion: target.connectorVersion,
        sourceClass: target.sourceClass, model: target.model, returnedModel: null, vendorCache: headers.get("x-brd-cache"),
        market: plan.market, language: plan.language,
        ...(task.city === undefined ? {} : { city: task.city }),
        answerText, citations: collectCitations(references, ""),
        usage: { inputTokens: 0, outputTokens: 0, searchCalls: 1 },
        providerRequestId: null, collectedAt: new Date().toISOString(),
      }
    },
  }
}
