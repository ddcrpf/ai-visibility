import { BUYER_INTENTS, type BuyerIntent, QUESTION_LANGUAGES, type QuestionLanguage } from "../../../lib/question-library/types"
import { INDIA_MARKET, isValidCitySelection } from "../cities"
import type { EntitySpec } from "./entities"

export type DefinitionQuestion = {
  id: string
  text: string
  intentId: string
  kind: "discovery" | "recognition"
  /** Buyer intent from the question library; absent on questions written before it. */
  intent?: BuyerIntent
  /** Wording language ("en" or Hinglish "hi-Latn"); absent means the definition's language. */
  language?: QuestionLanguage
  /** The need's material constraints from its card, shown to labellers; absent on questions without a card. */
  constraints?: string
}

/** The frozen study_versions.definition shape shared by planning, scoring and the report. */
export type StudyDefinition = {
  brand: EntitySpec
  competitors: EntitySpec[]
  questions: DefinitionQuestion[]
  market: string
  language: string
  repetitions: number
  targetKeys: string[]
  /** Launch-list city ids (market IN only); absent on definitions created before city geography. */
  cities?: string[]
}

type Json = Record<string, unknown>

function isRecord(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== ""
}

function parseEntity(value: unknown): EntitySpec | null {
  if (!isRecord(value) || !isText(value.id) || !isText(value.name)) return null
  if (!Array.isArray(value.aliases) || !value.aliases.every((alias) => typeof alias === "string")) return null
  return { id: value.id, name: value.name, aliases: [...value.aliases] }
}

function parseQuestion(value: unknown): DefinitionQuestion | null {
  if (!isRecord(value) || !isText(value.id) || !isText(value.text) || !isText(value.intentId)) return null
  if (value.kind !== "discovery" && value.kind !== "recognition") return null
  const { intent, language, constraints } = value
  if (constraints !== undefined && !isText(constraints)) return null
  if (intent !== undefined && !isOneOf(intent, BUYER_INTENTS)) return null
  if (language !== undefined && !isOneOf(language, QUESTION_LANGUAGES)) return null
  return {
    id: value.id, text: value.text, intentId: value.intentId, kind: value.kind,
    ...(intent === undefined ? {} : { intent }),
    ...(language === undefined ? {} : { language }),
    ...(constraints === undefined ? {} : { constraints }),
  }
}

function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
}

function parseAll<T>(value: unknown, parse: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(value)) return null
  const parsed = value.map(parse)
  return parsed.every((item): item is T => item !== null) ? parsed : null
}

export function parseStudyDefinition(value: unknown): StudyDefinition | null {
  if (!isRecord(value) || !isText(value.market) || !isText(value.language)) return null
  if (typeof value.repetitions !== "number" || !Number.isSafeInteger(value.repetitions) || value.repetitions < 1) return null
  const brand = parseEntity(value.brand)
  const competitors = parseAll(value.competitors, parseEntity)
  const questions = parseAll(value.questions, parseQuestion)
  const targetKeys = parseAll(value.targetKeys, (key) => (isText(key) ? key : null))
  if (!brand || !competitors || !questions || questions.length === 0 || !targetKeys) return null
  const cities = value.cities
  if (cities !== undefined && (!Array.isArray(cities) || !isValidCitySelection(cities) || value.market !== INDIA_MARKET)) return null
  return {
    brand,
    competitors,
    questions,
    market: value.market,
    language: value.language,
    repetitions: value.repetitions,
    targetKeys,
    ...(cities === undefined ? {} : { cities: [...cities] }),
  }
}
