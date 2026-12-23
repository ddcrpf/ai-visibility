import type { CollectionLimits } from "./contracts"
import { CONNECTOR_LIMITS } from "./worker/connector-dispatch"
import { JUDGE_MAX_TOKENS } from "./analysis/recommendation-judge"

export type ModelPrice = {
  inputUsdPerMtok: number
  outputUsdPerMtok: number
  searchUsdPerCall: number
  /** Where the figures were taken from. Confirm the page before a paid run; prices move. */
  source: string
}

/**
 * Rows already published in supabase/migrations/20261119090000_pilot_model_prices.sql.
 * They are list-price estimates for the spend cap, not an invoice.
 */
export const MODEL_PRICES: Readonly<Record<string, ModelPrice>> = {
  "gpt-6.1-sol": {
    inputUsdPerMtok: 2, outputUsdPerMtok: 10, searchUsdPerCall: 0.01,
    source: "https://developers.openai.com/api/docs/pricing",
  },
  "claude-sonnet-5-5": {
    inputUsdPerMtok: 2, outputUsdPerMtok: 10, searchUsdPerCall: 0.01,
    source: "https://platform.claude.com/docs/en/about-claude/pricing",
  },
  "claude-opus-5-5": {
    inputUsdPerMtok: 4, outputUsdPerMtok: 20, searchUsdPerCall: 0.01,
    source: "https://platform.claude.com/docs/en/about-claude/pricing",
  },
}

/** Used when a model has no row, so a missing price cannot under-count the cap. */
export const UNKNOWN_CALL_CEILING_USD = 0.5

/**
 * Collector input reserve. Web-search calls bill the question plus retrieved context, and the
 * provider does not expose a hard input cap. 32,000 tokens covers the pilot range recorded in
 * the price migration (about 15,000 to 25,000) with headroom. Questions longer than
 * MAX_QUESTION_CHARS are refused before any call.
 */
export const COLLECTOR_INPUT_TOKEN_CEILING = 32_000
/** Judge input reserve: the question, the collected answer (up to the output ceiling), and the brand list. */
export const JUDGE_INPUT_TOKEN_CEILING = 20_000
/** Questions above this length are refused so the collector reserve stays a real ceiling. */
export const MAX_QUESTION_CHARS = 4_000

export function modelPrice(model: string | null | undefined): ModelPrice | null {
  if (!model) return null
  return MODEL_PRICES[model] ?? null
}

/** Worst case for one collector call, from the frozen token and search ceilings. */
export function collectorWorstCaseUsd(model: string | null, limits: CollectionLimits = CONNECTOR_LIMITS): number {
  const price = modelPrice(model)
  if (!price) return UNKNOWN_CALL_CEILING_USD
  return (COLLECTOR_INPUT_TOKEN_CEILING * price.inputUsdPerMtok + limits.maxOutputTokens * price.outputUsdPerMtok) / 1_000_000
    + limits.maxSearchCalls * price.searchUsdPerCall
}

export function measuredTokenCostUsd(model: string | null, usage: { inputTokens: number; outputTokens: number; searchCalls: number }): number {
  const price = modelPrice(model)
  if (!price) return UNKNOWN_CALL_CEILING_USD
  return (usage.inputTokens * price.inputUsdPerMtok + usage.outputTokens * price.outputUsdPerMtok) / 1_000_000
    + usage.searchCalls * price.searchUsdPerCall
}

/** True only when both token counts are present. A search count alone does not make the token bill known. */
export function tokenUsageComplete(usage: { inputTokens: number; outputTokens: number }): boolean {
  return usage.inputTokens > 0 && usage.outputTokens > 0
}

/**
 * Recorded cost for a token-priced call. Incomplete usage is charged at the reserve, and a
 * measured cost above the reserve is kept, so the ledger never understates the bill.
 */
export function chargedTokenCostUsd(
  model: string | null,
  usage: { inputTokens: number; outputTokens: number; searchCalls: number },
  worstCaseUsd: number,
): number {
  if (!tokenUsageComplete(usage)) return worstCaseUsd
  return Math.max(measuredTokenCostUsd(model, usage), 0)
}

export function judgeWorstCaseUsd(model: string | null): number {
  const price = modelPrice(model)
  if (!price) return UNKNOWN_CALL_CEILING_USD
  return (JUDGE_INPUT_TOKEN_CEILING * price.inputUsdPerMtok + JUDGE_MAX_TOKENS * price.outputUsdPerMtok) / 1_000_000
}

export function measuredJudgeCostUsd(model: string | null, usage: { inputTokens: number; outputTokens: number }): number {
  return chargedTokenCostUsd(model, { ...usage, searchCalls: 0 }, judgeWorstCaseUsd(model))
}

/**
 * Apify free-plan ceilings so the cap is not under-counted.
 * Google page + AI Overview: free-plan events reported from the actor pricing tab on 2026-11-24
 * (https://apify.com/apify/google-search-scraper/pricing and https://use-apify.com/docs/how-to-use-apify/scrape-google-serp).
 * The store page's "from $1.80 / 1,000" is the discounted floor, not this ceiling.
 * ChatGPT: the actor page says "from $3 / 1,000" (https://apify.com/apify/chatgpt-search-scraper).
 * The free-plan rate was not on that page, so the ceiling is the free-plan ChatGPT add-on rate ($0.20)
 * published for the same vendor. Set APIFY_GOOGLE_USD_PER_RESULT or APIFY_CHATGPT_USD_PER_RESULT
 * to your plan's rate. A shared APIFY_USD_PER_RESULT can only raise a rate, never lower it,
 * so one actor's cheaper plan cannot under-price the other.
 */
export const APIFY_FREE_PLAN_USD = {
  googlePage: 0.0045,
  googleAiOverview: 0.003,
  chatGptSearch: 0.2,
} as const

function positiveRate(raw: string | undefined): number | null {
  const value = Number(raw)
  return Number.isFinite(value) && value > 0 ? value : null
}

function apifyDefaultUsd(actor: "google" | "chatgpt"): number {
  return actor === "chatgpt" ? APIFY_FREE_PLAN_USD.chatGptSearch : APIFY_FREE_PLAN_USD.googlePage + APIFY_FREE_PLAN_USD.googleAiOverview
}

export function apifyUsdPerResult(actor: "google" | "chatgpt", env: Partial<Record<string, string | undefined>> = {}): number {
  const specific = positiveRate(actor === "google" ? env.APIFY_GOOGLE_USD_PER_RESULT : env.APIFY_CHATGPT_USD_PER_RESULT)
  if (specific !== null) return specific
  const shared = positiveRate(env.APIFY_USD_PER_RESULT)
  const fallback = apifyDefaultUsd(actor)
  return shared === null ? fallback : Math.max(shared, fallback)
}

/** Page is always billed; the overview add-on is billed only when an overview was captured. */
export function apifyMeasuredUsd(actor: "google" | "chatgpt", overviewCaptured: boolean, env: Partial<Record<string, string | undefined>> = {}): number {
  const reserved = apifyUsdPerResult(actor, env)
  if (actor === "chatgpt") return reserved
  const observed = APIFY_FREE_PLAN_USD.googlePage + (overviewCaptured ? APIFY_FREE_PLAN_USD.googleAiOverview : 0)
  // An actor-specific override is the operator's rate. Otherwise never record less than the observed events,
  // and never less than the reserve when the override raised it.
  return env.APIFY_GOOGLE_USD_PER_RESULT ? reserved : Math.max(observed, env.APIFY_USD_PER_RESULT ? reserved : observed)
}
