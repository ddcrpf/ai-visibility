import { randomUUID } from "node:crypto"

import type { EntitySpec } from "../analysis/entities"
import { labelsFromParsed, shouldStopForCap, type AnswerLabels } from "../analysis/recommendation-judge"
import { judgeAnswer } from "../analysis/recommendation-judge"
import { judgeAnswerOpenAI } from "../analysis/openai-judge"
import { usageFromJudgeError } from "../analysis/recommendation-judge"
import { cityById } from "../cities"
import { createApifyChatGptConnector, createApifyGoogleConnector, DEFAULT_APIFY_CHATGPT_ACTOR, DEFAULT_APIFY_GOOGLE_ACTOR } from "../connectors/apify"
import { createAnthropicConnector } from "../connectors/anthropic"
import { createBrightDataChatGptConnector } from "../connectors/brightdata-chatgpt"
import { createBrightDataGoogleConnector } from "../connectors/brightdata-google"
import { createGeminiConnector } from "../connectors/gemini"
import { createOpenAIConnector } from "../connectors/openai"
import { NO_ANSWER_SHOWN, type LocationSupport, type MeasurementConnector, type MeasurementObservation, type MeasurementTarget } from "../contracts"
import { createMeasurementPlan } from "../planner"
import { apifyMeasuredUsd, apifyUsdPerResult, collectorWorstCaseUsd, judgeWorstCaseUsd, measuredJudgeCostUsd, measuredTokenCostUsd, UNKNOWN_CALL_CEILING_USD } from "../pricing"
import { createRequestBudget, CONNECTOR_LIMITS } from "../worker/connector-dispatch"

export type StudyEntity = { id: string; name: string; aliases?: string[] }
export type StudyConfig = {
  name: string
  market: string
  language: string
  cities?: string[]
  brand: StudyEntity
  competitors: StudyEntity[]
  questions: Array<{ id: string; text: string; need?: string }>
  collectors?: string[]
  repetitions?: number
  /** Label answers with the codebook judge. Dry-run labels locally and makes no judge call. */
  judge?: boolean
}

type Env = Partial<Record<string, string | undefined>>

type CollectorKind = {
  locationSupport: LocationSupport
  price: "tokens" | "apify-google" | "apify-chatgpt" | "unpriced"
  model: (env: Env) => string | null
}

export const COLLECTOR_CATALOG: Readonly<Record<string, CollectorKind>> = {
  "openai-web-search": { locationSupport: "city", price: "tokens", model: (env) => env.APP_OPENAI_MODEL || "gpt-6.1-sol" },
  "anthropic-web-search": { locationSupport: "city", price: "tokens", model: (env) => env.APP_ANTHROPIC_MODEL || "claude-sonnet-5-5" },
  "gemini-google-search": { locationSupport: "city", price: "tokens", model: (env) => env.APP_GEMINI_MODEL || "gemini-2.5-flash" },
  "brightdata-google-aio": { locationSupport: "city", price: "unpriced", model: () => null },
  "brightdata-chatgpt": { locationSupport: "country", price: "unpriced", model: () => null },
  "apify-google-aio": { locationSupport: "city", price: "apify-google", model: () => null },
  "apify-chatgpt": { locationSupport: "country", price: "apify-chatgpt", model: () => null },
}

export type EstimateLine = {
  collectorId: string
  locationSupport: LocationSupport
  calls: number
  worstCaseUsdEach: number
  worstCaseUsd: number
  note: string
}

export type Estimate = {
  lines: EstimateLine[]
  judgeCalls: number
  judgeWorstCaseUsdEach: number
  judgeWorstCaseUsd: number
  worstCaseUsd: number
  capUsd: number | null
}

export type ResultRow = {
  collectorId: string
  locationSupport: LocationSupport
  city?: string
  question: string
  answerText: string | null
  costUsd: number
  labels: AnswerLabels | null
  error: string | null
}

export type RunStatus = "completed" | "partial" | "capped" | "needs-confirmation" | "failed"

export type RunReport = {
  runId: string
  name: string
  status: RunStatus
  dryRun: boolean
  estimate: Estimate
  spentUsd: number
  spendCapUsd: number | null
  results: ResultRow[]
}

function entitiesOf(config: StudyConfig): EntitySpec[] {
  return [config.brand, ...config.competitors].map((entity) => ({ id: entity.id, name: entity.name, aliases: entity.aliases ?? [] }))
}

function collectorIds(config: StudyConfig): string[] {
  const ids = config.collectors?.length ? config.collectors : ["openai-web-search"]
  for (const id of ids) if (!COLLECTOR_CATALOG[id]) throw new Error(`Unknown collector: ${id}`)
  return ids
}

function worstCaseEach(kind: CollectorKind, model: string | null, env: Env): { usd: number; note: string } {
  if (kind.price === "apify-google") {
    return { usd: apifyUsdPerResult("google", env), note: "Apify free-plan ceiling per result (one page + one AI Overview). Set APIFY_USD_PER_RESULT to your plan." }
  }
  if (kind.price === "apify-chatgpt") {
    return { usd: apifyUsdPerResult("chatgpt", env), note: "Apify ChatGPT ceiling per result. The actor page says from $3/1,000; this ceiling is the higher free-plan add-on rate. Set APIFY_USD_PER_RESULT to your plan." }
  }
  if (kind.price === "unpriced") {
    return { usd: UNKNOWN_CALL_CEILING_USD, note: "No price row for this vendor. The cap uses a per-call ceiling so it cannot be under-counted." }
  }
  const priced = model ? `model ${model}` : "no model"
  return { usd: collectorWorstCaseUsd(model), note: `Token and search ceiling for ${priced}. Confirm the provider price page.` }
}

export function estimateStudy(config: StudyConfig, env: Env = {}, capUsd: number | null = null): Estimate {
  const repetitions = config.repetitions ?? 1
  const cities = config.cities?.length ? config.cities.length : 1
  const calls = config.questions.length * cities * repetitions
  const lines = collectorIds(config).map((id) => {
    const kind = COLLECTOR_CATALOG[id]
    const each = worstCaseEach(kind, kind.model(env), env)
    return {
      collectorId: id, locationSupport: kind.locationSupport, calls,
      worstCaseUsdEach: each.usd, worstCaseUsd: each.usd * calls, note: each.note,
    }
  })
  const judge = config.judge !== false
  const judgeModel = COLLECTOR_CATALOG["openai-web-search"].model(env)
  const judgeEach = judge ? judgeWorstCaseUsd(judgeModel) : 0
  const judgeCalls = judge ? lines.reduce((sum, line) => sum + line.calls, 0) : 0
  const collection = lines.reduce((sum, line) => sum + line.worstCaseUsd, 0)
  return {
    lines, judgeCalls, judgeWorstCaseUsdEach: judgeEach, judgeWorstCaseUsd: judgeEach * judgeCalls,
    worstCaseUsd: collection + judgeEach * judgeCalls, capUsd,
  }
}

export function formatEstimate(estimate: Estimate, dryRun: boolean): string {
  const money = (value: number) => `$${value.toFixed(4)}`
  const lines = [
    `Worst case ${money(estimate.worstCaseUsd)} before any call.${dryRun ? " Dry run: no API calls." : ""}`,
    ...estimate.lines.map((line) => `  ${line.collectorId} (${line.locationSupport}): ${line.calls} x ${money(line.worstCaseUsdEach)} = ${money(line.worstCaseUsd)}. ${line.note}`),
    estimate.judgeCalls > 0
      ? `  judge: ${estimate.judgeCalls} x ${money(estimate.judgeWorstCaseUsdEach)} = ${money(estimate.judgeWorstCaseUsd)}.`
      : "  judge: off.",
    estimate.capUsd === null ? "  spend cap: not set." : `  spend cap: ${money(estimate.capUsd)}.`,
  ]
  return lines.join("\n")
}

function plannedTasks(config: StudyConfig, env: Env, runId: string) {
  const tasks: Array<{ collectorId: string; locationSupport: LocationSupport; task: { key: string; targetKey: string; questionId: string; questionText: string; repetition: number; city?: string }; target: MeasurementTarget; planMarket: string; planLanguage: string }> = []
  for (const id of collectorIds(config)) {
    const kind = COLLECTOR_CATALOG[id]
    const target: MeasurementTarget = {
      key: id, connectorId: id, connectorVersion: "quickstart-1",
      sourceClass: kind.price === "tokens" ? "provider-api" : "licensed-feed",
      model: kind.model(env), enabled: true, markets: [config.market], languages: [config.language],
      supportsCitations: true, locationSupport: kind.locationSupport,
    }
    const plan = createMeasurementPlan({
      runId, organizationId: "local", studyVersionId: "quickstart",
      market: config.market, language: config.language, targetSelection: [id],
      questions: config.questions, repetitions: config.repetitions ?? 1, maxTasks: 10_000,
      ...(config.cities?.length ? { cities: config.cities } : {}),
    }, [target])
    for (const task of plan.tasks) {
      tasks.push({ collectorId: id, locationSupport: kind.locationSupport, task, target: plan.targets[0], planMarket: plan.market, planLanguage: plan.language })
    }
  }
  return tasks
}

export function dryRunAnswer(cityName: string | undefined, brand: string, competitors: readonly string[]): string {
  const where = cityName ? ` in ${cityName}` : ""
  const [first, second] = competitors
  const lines = [
    `For oily skin${where}, ${brand} and ${first ?? "another option"} are both good options.`,
    `${brand} is a solid pick, though it is a bit pricey.`,
  ]
  if (first) lines.push(`${first} is my top pick.`)
  if (second) lines.push(`Go with ${second} if you also want a tinted finish.`)
  return lines.join(" ")
}

function dryRunLabels(answer: string, entities: readonly EntitySpec[], brand: StudyEntity, competitors: readonly StudyEntity[]): AnswerLabels {
  const [first, second] = competitors
  const parsed = {
    answer_type: "answer",
    entities: entities.map((entity) => {
      if (entity.id === brand.id) {
        return { id: entity.id, named: true, recommended: "yes", condition: "fits", top_pick: false, warning: true, paid: false, evidence: `${brand.name} is a solid pick, though it is a bit pricey.` }
      }
      if (first && entity.id === first.id) {
        return { id: entity.id, named: true, recommended: "yes", condition: "fits", top_pick: true, warning: false, paid: false, evidence: `${first.name} is my top pick.` }
      }
      if (second && entity.id === second.id) {
        return { id: entity.id, named: true, recommended: "yes", condition: "extra-condition", top_pick: false, warning: false, paid: false, evidence: `Go with ${second.name} if you also want a tinted finish.` }
      }
      return { id: entity.id, named: false, recommended: "no", condition: "n/a", top_pick: false, warning: false, paid: false, evidence: "" }
    }),
    others_recommended: [],
  }
  return labelsFromParsed(parsed, answer, entities, "dry-run")
}

function credentialError(id: string, env: Env): string | null {
  if (id === "openai-web-search" && !env.OPENAI_API_KEY) return "OPENAI_API_KEY is not set"
  if (id === "anthropic-web-search" && !env.ANTHROPIC_API_KEY) return "ANTHROPIC_API_KEY is not set"
  if (id === "gemini-google-search" && !env.GEMINI_API_KEY) return "GEMINI_API_KEY is not set"
  if ((id === "brightdata-google-aio" || id === "brightdata-chatgpt") && !env.BRIGHTDATA_API_TOKEN) return "BRIGHTDATA_API_TOKEN is not set"
  if (id === "brightdata-google-aio" && !env.BRIGHTDATA_SERP_ZONE) return "BRIGHTDATA_SERP_ZONE is not set"
  if (id === "brightdata-chatgpt" && !env.BRIGHTDATA_CHATGPT_DATASET_ID) return "BRIGHTDATA_CHATGPT_DATASET_ID is not set"
  if ((id === "apify-google-aio" || id === "apify-chatgpt") && !env.APIFY_TOKEN) return "APIFY_TOKEN is not set"
  return null
}

export function connectorForQuickstart(id: string, env: Env, fetchImpl?: typeof fetch): MeasurementConnector {
  const rawDir = env.APP_RAW_RESPONSE_DIR || undefined
  const fetch = fetchImpl
  if (id === "openai-web-search") return createOpenAIConnector({ apiKey: env.OPENAI_API_KEY ?? "", model: COLLECTOR_CATALOG[id].model(env) ?? "", fetchImpl: fetch, rawDir })
  if (id === "anthropic-web-search") return createAnthropicConnector({ apiKey: env.ANTHROPIC_API_KEY ?? "", model: COLLECTOR_CATALOG[id].model(env) ?? "", fetchImpl: fetch, rawDir })
  if (id === "gemini-google-search") return createGeminiConnector({ apiKey: env.GEMINI_API_KEY ?? "", model: COLLECTOR_CATALOG[id].model(env) ?? "", fetchImpl: fetch, rawDir })
  if (id === "brightdata-google-aio") return createBrightDataGoogleConnector({ apiToken: env.BRIGHTDATA_API_TOKEN ?? "", zone: env.BRIGHTDATA_SERP_ZONE ?? "", fetchImpl: fetch, rawDir })
  if (id === "brightdata-chatgpt") return createBrightDataChatGptConnector({ apiToken: env.BRIGHTDATA_API_TOKEN ?? "", datasetId: env.BRIGHTDATA_CHATGPT_DATASET_ID ?? "", fetchImpl: fetch, rawDir })
  if (id === "apify-google-aio") {
    return createApifyGoogleConnector({
      apiToken: env.APIFY_TOKEN ?? "", actorId: env.APIFY_GOOGLE_ACTOR || DEFAULT_APIFY_GOOGLE_ACTOR,
      locationInput: env.APIFY_GOOGLE_LOCATION_INPUT, fetchImpl: fetch, rawDir,
    })
  }
  if (id === "apify-chatgpt") {
    return createApifyChatGptConnector({ apiToken: env.APIFY_TOKEN ?? "", actorId: env.APIFY_CHATGPT_ACTOR || DEFAULT_APIFY_CHATGPT_ACTOR, fetchImpl: fetch, rawDir })
  }
  throw new Error(`Unknown collector: ${id}`)
}

function costOf(kind: CollectorKind, model: string | null, observation: MeasurementObservation, env: Env): number {
  if (kind.price === "apify-google") return apifyMeasuredUsd("google", observation.answerText !== NO_ANSWER_SHOWN, env)
  if (kind.price === "apify-chatgpt") return apifyMeasuredUsd("chatgpt", true, env)
  if (kind.price === "unpriced") return UNKNOWN_CALL_CEILING_USD
  const measured = measuredTokenCostUsd(model, observation.usage)
  return measured > 0 ? measured : collectorWorstCaseUsd(model)
}

export async function executeStudy(config: StudyConfig, options: {
  env?: Env
  dryRun?: boolean
  confirmed?: boolean
  capUsd?: number | null
  fetchImpl?: typeof fetch
  connectors?: ReadonlyMap<string, MeasurementConnector>
  runId?: string
}): Promise<RunReport> {
  const env = options.env ?? {}
  const dryRun = options.dryRun === true
  const capUsd = options.capUsd ?? null
  const estimate = estimateStudy(config, env, capUsd)
  const runId = options.runId ?? randomUUID()
  const base = { runId, name: config.name, dryRun, estimate, spendCapUsd: capUsd, results: [] as ResultRow[] }
  if (!dryRun && !options.confirmed) return { ...base, status: "needs-confirmation", spentUsd: 0 }
  if (!dryRun && (capUsd === null || !(capUsd > 0))) throw new Error("A paid run needs --spend-cap or SPEND_CAP_USD greater than 0")
  if (!dryRun) {
    for (const id of collectorIds(config)) {
      const missing = credentialError(id, env)
      if (missing && !options.connectors?.has(id)) throw new Error(missing)
    }
  }

  const entities = entitiesOf(config)
  const tasks = plannedTasks(config, env, runId)
  let spent = 0
  let capped = false
  const results: ResultRow[] = []
  const judgeOn = config.judge !== false
  const judgeModel = COLLECTOR_CATALOG["openai-web-search"].model(env)

  for (const item of tasks) {
    const kind = COLLECTOR_CATALOG[item.collectorId]
    const model = item.target.model
    const each = worstCaseEach(kind, model, env).usd
    if (!dryRun && shouldStopForCap(spent, 1, each, capUsd ?? 0)) { capped = true; break }
    const cityName = item.task.city ? cityById(item.task.city)?.name : undefined
    try {
      let observation: MeasurementObservation
      if (dryRun) {
        observation = {
          taskKey: item.task.key, targetKey: item.target.key, connectorId: item.collectorId, connectorVersion: item.target.connectorVersion,
          sourceClass: item.target.sourceClass, model, market: item.planMarket, language: item.planLanguage,
          ...(item.task.city === undefined ? {} : { city: item.task.city }),
          answerText: dryRunAnswer(cityName, config.brand.name, config.competitors.map((competitor) => competitor.name)),
          citations: [], usage: { inputTokens: 0, outputTokens: 0, searchCalls: 0 },
          providerRequestId: null, collectedAt: new Date().toISOString(),
        }
      } else {
        const connector = options.connectors?.get(item.collectorId) ?? connectorForQuickstart(item.collectorId, env, options.fetchImpl)
        const budget = createRequestBudget(CONNECTOR_LIMITS)
        const value = await connector.collect({
          plan: { runId, organizationId: "local", studyVersionId: "quickstart", market: item.planMarket, language: item.planLanguage, targets: [item.target], unavailable: [], tasks: [item.task], ...(config.cities ? { cities: config.cities } : {}) },
          target: item.target, task: item.task, budget,
        })
        observation = value as MeasurementObservation
        const cost = costOf(kind, model, observation, env)
        spent += cost
      }
      let labels: AnswerLabels | null = null
      let labelCost = 0
      if (judgeOn && observation.answerText !== NO_ANSWER_SHOWN) {
        const need = config.questions.find((question) => question.id === item.task.questionId)?.need
        if (dryRun) labels = dryRunLabels(observation.answerText, entities, config.brand, config.competitors)
        else if (shouldStopForCap(spent, 1, judgeWorstCaseUsd(judgeModel), capUsd ?? 0)) capped = true
        else if (env.OPENAI_API_KEY) {
          try {
            const judged = await judgeAnswerOpenAI({ apiKey: env.OPENAI_API_KEY, model: judgeModel ?? "gpt-6.1-sol", fetchImpl: options.fetchImpl }, item.task.questionText, observation.answerText, entities, need)
            labels = judged.labels
            labelCost = measuredJudgeCostUsd(judgeModel, judged.usage)
          } catch (error) {
            const usage = usageFromJudgeError(error)
            if (usage) spent += measuredJudgeCostUsd(judgeModel, usage)
            throw error
          }
        } else if (env.ANTHROPIC_API_KEY) {
          const judged = await judgeAnswer({ apiKey: env.ANTHROPIC_API_KEY, fetchImpl: options.fetchImpl }, item.task.questionText, observation.answerText, entities, need)
          labels = judged.labels
          labelCost = measuredJudgeCostUsd(env.APP_JUDGE_MODEL || "claude-haiku-5-5", judged.usage)
        }
        spent += labelCost
      }
      results.push({
        collectorId: item.collectorId, locationSupport: item.locationSupport, city: item.task.city, question: item.task.questionText,
        answerText: observation.answerText, costUsd: dryRun ? 0 : costOf(kind, model, observation, env) + labelCost, labels, error: null,
      })
      if (capped) break
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      results.push({
        collectorId: item.collectorId, locationSupport: item.locationSupport, city: item.task.city, question: item.task.questionText,
        answerText: null, costUsd: 0, labels: null, error: message,
      })
    }
  }

  const failed = results.filter((row) => row.error).length
  const status: RunStatus = capped ? "capped" : results.length === 0 || failed === results.length ? "failed" : failed > 0 ? "partial" : "completed"
  return { ...base, status, spentUsd: spent, results }
}
