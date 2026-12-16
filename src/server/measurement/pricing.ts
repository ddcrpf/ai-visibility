import type { CollectionLimits } from "./contracts"
import { CONNECTOR_LIMITS } from "./worker/connector-dispatch"
import { JUDGE_MAX_INPUT_TOKENS_FOR_CAP, JUDGE_MAX_TOKENS } from "./analysis/recommendation-judge"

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

const INPUT_TOKEN_CEILING = 4_000

export function modelPrice(model: string | null | undefined): ModelPrice | null {
  if (!model) return null
  return MODEL_PRICES[model] ?? null
}

/** Worst case for one collector call, from the frozen token and search ceilings. */
export function collectorWorstCaseUsd(model: string | null, limits: CollectionLimits = CONNECTOR_LIMITS): number {
  const price = modelPrice(model)
  if (!price) return UNKNOWN_CALL_CEILING_USD
  return (INPUT_TOKEN_CEILING * price.inputUsdPerMtok + limits.maxOutputTokens * price.outputUsdPerMtok) / 1_000_000
    + limits.maxSearchCalls * price.searchUsdPerCall
}

export function measuredTokenCostUsd(model: string | null, usage: { inputTokens: number; outputTokens: number; searchCalls: number }): number {
  const price = modelPrice(model)
  if (!price) return UNKNOWN_CALL_CEILING_USD
  return (usage.inputTokens * price.inputUsdPerMtok + usage.outputTokens * price.outputUsdPerMtok) / 1_000_000
    + usage.searchCalls * price.searchUsdPerCall
}

export function judgeWorstCaseUsd(model: string | null): number {
  const price = modelPrice(model)
  if (!price) return UNKNOWN_CALL_CEILING_USD
  return (JUDGE_MAX_INPUT_TOKENS_FOR_CAP * price.inputUsdPerMtok + JUDGE_MAX_TOKENS * price.outputUsdPerMtok) / 1_000_000
}

export function measuredJudgeCostUsd(model: string | null, usage: { inputTokens: number; outputTokens: number }): number {
  return measuredTokenCostUsd(model, { ...usage, searchCalls: 0 })
}

/**
 * Apify free-plan ceilings so the cap is not under-counted.
 * Google page + AI Overview: free-plan events reported from the actor pricing tab on 2026-11-24
 * (https://apify.com/apify/google-search-scraper/pricing and https://use-apify.com/docs/how-to-use-apify/scrape-google-serp).
 * The store page's "from $1.80 / 1,000" is the discounted floor, not this ceiling.
 * ChatGPT: the actor page says "from $3 / 1,000" (https://apify.com/apify/chatgpt-search-scraper).
 * The free-plan rate was not on that page, so the ceiling is the free-plan ChatGPT add-on rate ($0.20)
 * published for the same vendor. Set APIFY_USD_PER_RESULT to your plan's real rate.
 */
export const APIFY_FREE_PLAN_USD = {
  googlePage: 0.0045,
  googleAiOverview: 0.003,
  chatGptSearch: 0.2,
} as const

export function apifyUsdPerResult(actor: "google" | "chatgpt", env: Partial<Record<string, string | undefined>> = {}): number {
  const override = Number(env.APIFY_USD_PER_RESULT)
  if (Number.isFinite(override) && override > 0) return override
  if (actor === "chatgpt") return APIFY_FREE_PLAN_USD.chatGptSearch
  return APIFY_FREE_PLAN_USD.googlePage + APIFY_FREE_PLAN_USD.googleAiOverview
}

/** Page is always billed; the overview add-on is billed only when an overview was captured. */
export function apifyMeasuredUsd(actor: "google" | "chatgpt", overviewCaptured: boolean, env: Partial<Record<string, string | undefined>> = {}): number {
  if (env.APIFY_USD_PER_RESULT) return apifyUsdPerResult(actor, env)
  if (actor === "chatgpt") return APIFY_FREE_PLAN_USD.chatGptSearch
  return APIFY_FREE_PLAN_USD.googlePage + (overviewCaptured ? APIFY_FREE_PLAN_USD.googleAiOverview : 0)
}
