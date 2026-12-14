import { parseCompetitor } from "../../lib/competitor-entries"
import { namesAny } from "../../lib/question-library/generate"
import { BUYER_INTENTS, type BuyerIntent, QUESTION_LANGUAGES, type QuestionLanguage } from "../../lib/question-library/types"
import { INDIA_MARKET, isValidCitySelection } from "../measurement/cities"
import type { MeasurementTarget } from "../measurement/contracts"

/** Launch scope is India only; every new report measures a set of Indian cities. */
export const ALLOWED_MARKETS = [INDIA_MARKET] as const
export const ALLOWED_LANGUAGES = ["en", "hi", "de", "es"] as const

const MAX_TEXT = 300
const MAX_QUESTIONS = 20
const MAX_COMPETITORS = 10
const MAX_ALIASES = 10
const INTENT_ID = /^[a-z0-9][a-z0-9.:_-]{0,119}$/

export interface ReportQuestion {
  text: string
  kind: "discovery" | "recognition"
  intent?: BuyerIntent
  intentId?: string
  language?: QuestionLanguage
}

export interface StartReportInput {
  brandName: string
  /** Other names answers use for the brand, such as "acmepharma" for "Acme Pharmacy"; matched like the name. */
  brandAliases?: string[]
  /** Each entry is a name, optionally with bracketed aliases: "Apollo 24|7 (Apollo Pharmacy)". */
  competitors: string[]
  questions: ReportQuestion[]
  market: string
  language: string
  targetKeys: string[]
  cities: string[]
  submissionId: string
}

function cleanText(value: unknown): string | null {
  if (typeof value !== "string") return null
  const text = value.trim()
  return text !== "" && text.length <= MAX_TEXT ? text : null
}

function cleanList<T>(values: unknown, max: number, clean: (value: unknown) => T | null, min: number): T[] | null {
  if (!Array.isArray(values) || values.length < min || values.length > max) return null
  const cleaned = values.map(clean)
  return cleaned.every((item): item is T => item !== null) ? cleaned : null
}

/** A competitor entry is a name with optional bracketed aliases, each bounded like the brand's. */
function cleanCompetitor(value: unknown): string | null {
  const entry = cleanText(value)
  if (!entry) return null
  const { name, aliases } = parseCompetitor(entry)
  return cleanText(name) && aliases.length <= MAX_ALIASES ? entry : null
}

function cleanQuestion(value: unknown): ReportQuestion | null {
  const record = value as Partial<Record<keyof ReportQuestion, unknown>> | null
  const text = cleanText(record?.text)
  if (!text || (record?.kind !== "discovery" && record?.kind !== "recognition")) return null
  const { intent, intentId, language } = record
  if (intent !== undefined && !(typeof intent === "string" && isOneOf(intent, BUYER_INTENTS))) return null
  if (intentId !== undefined && !(typeof intentId === "string" && INTENT_ID.test(intentId))) return null
  if (language !== undefined && !(typeof language === "string" && isOneOf(language, QUESTION_LANGUAGES))) return null
  return {
    text, kind: record.kind,
    ...(intent === undefined ? {} : { intent: intent as BuyerIntent }),
    ...(intentId === undefined ? {} : { intentId }),
    ...(language === undefined ? {} : { language: language as QuestionLanguage }),
  }
}

/**
 * Organic visibility is measured over discovery questions only, so a question that names the brand is a recognition
 * probe whatever the browser sent. Its intent id gets a suffix so one intent never mixes kinds.
 */
function classifyByBrand(question: ReportQuestion, brandNames: string[]): ReportQuestion {
  if (question.kind === "recognition" || !namesAny(question.text, brandNames)) return question
  return { ...question, kind: "recognition", ...(question.intentId ? { intentId: `${question.intentId}.branded` } : {}) }
}

/** Keeps the first of questions whose wording differs only in case or spacing. */
function distinctQuestions(questions: ReportQuestion[]): ReportQuestion[] {
  const seen = new Set<string>()
  return questions.filter((question) => {
    const normalized = question.text.toLowerCase().replace(/\s+/g, " ")
    if (seen.has(normalized)) return false
    seen.add(normalized)
    return true
  })
}

/** The study contract refuses an intent that holds both discovery and recognition wordings. */
function mixesKinds(questions: readonly ReportQuestion[]): boolean {
  const kinds = new Map<string, ReportQuestion["kind"]>()
  return questions.some(({ intentId, kind }) => {
    if (!intentId) return false
    if (kinds.has(intentId) && kinds.get(intentId) !== kind) return true
    kinds.set(intentId, kind)
    return false
  })
}

function isOneOf(value: string, allowed: readonly string[]): boolean {
  return allowed.includes(value)
}

/** Returns trimmed, bounded input, or null when anything is out of range or unknown. */
export function parseReportInput(input: StartReportInput, registry: readonly MeasurementTarget[]): StartReportInput | null {
  const brandName = cleanText(input.brandName)
  const submissionId = cleanText(input.submissionId)
  const competitors = cleanList(input.competitors, MAX_COMPETITORS, cleanCompetitor, 0)
  const brandAliases = cleanList(input.brandAliases ?? [], MAX_ALIASES, cleanText, 0)
  const cleaned = cleanList(input.questions, MAX_QUESTIONS, cleanQuestion, 1)
  const questions = cleaned && brandName && brandAliases
    ? distinctQuestions(cleaned.map((question) => classifyByBrand(question, [brandName, ...brandAliases])))
    : null
  const known = registry.map((target) => target.key)
  const targetKeys = cleanList(input.targetKeys, known.length, (key) => (typeof key === "string" && isOneOf(key, known) ? key : null), 1)
  if (!questions?.some((question) => question.kind === "discovery") || mixesKinds(questions)) return null
  if (!brandName || !brandAliases || !submissionId || !competitors || !targetKeys) return null
  if (!isOneOf(input.market, ALLOWED_MARKETS) || !isOneOf(input.language, ALLOWED_LANGUAGES)) return null
  if (!Array.isArray(input.cities) || !isValidCitySelection(input.cities)) return null
  return {
    brandName, brandAliases, competitors, questions, market: input.market, language: input.language, targetKeys,
    cities: [...input.cities], submissionId,
  }
}
