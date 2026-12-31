import { readFileSync } from "node:fs"
import { join } from "node:path"

import { approvedBrandsForQuestion } from "./approved-brands"
import { foldName } from "./privacy"
import type { BrandSpec, CityRecord, QuestionSpec } from "./types"
import { BRANDS_VERSION, CITIES_VERSION, QUESTIONS_VERSION } from "./types"

type QuestionsFile = { version: string; questions: QuestionSpec[] }
type BrandsFile = { version: string; questions: Record<string, BrandSpec[]> }
type CitiesFile = {
  version: string
  attribution: string
  licence: string
  cities: CityRecord[]
}

const dataDir = join(process.cwd(), "data/commons")

function readJson<T>(name: string): T {
  return JSON.parse(readFileSync(join(dataDir, name), "utf8")) as T
}

let questionsFile: QuestionsFile | undefined
let brandsFile: BrandsFile | undefined
let citiesFile: CitiesFile | undefined

export function loadQuestions(): QuestionsFile {
  questionsFile ??= readJson<QuestionsFile>("questions.json")
  if (questionsFile.version !== QUESTIONS_VERSION) {
    throw new Error(`questions.json version ${questionsFile.version} does not match ${QUESTIONS_VERSION}`)
  }
  return questionsFile
}

export function loadBrands(): BrandsFile {
  brandsFile ??= readJson<BrandsFile>("brands.json")
  if (brandsFile.version !== BRANDS_VERSION) {
    throw new Error(`brands.json version ${brandsFile.version} does not match ${BRANDS_VERSION}`)
  }
  return brandsFile
}

export function loadCitiesFile(): CitiesFile {
  citiesFile ??= readJson<CitiesFile>("cities.json")
  if (citiesFile.version !== CITIES_VERSION) {
    throw new Error(`cities.json version ${citiesFile.version} does not match ${CITIES_VERSION}`)
  }
  return citiesFile
}

export function allQuestions(): QuestionSpec[] {
  return loadQuestions().questions
}

export function questionById(id: string): QuestionSpec | null {
  return allQuestions().find((question) => question.id === id) ?? null
}

export function brandsForQuestion(questionId: string): BrandSpec[] {
  const known = loadBrands().questions[questionId] ?? []
  const extra = approvedBrandsForQuestion(questionId).filter((brand) =>
    !known.some((item) => foldName(item.name) === foldName(brand.name)),
  )
  return [...known, ...extra]
}

export function cityById(id: string): CityRecord | null {
  return loadCitiesFile().cities.find((city) => city.id === id) ?? null
}

export function cityLabel(city: CityRecord): string {
  const area = city.admin1 && city.admin1 !== city.name ? `${city.admin1}, ` : ""
  return `${city.name}, ${area}${city.countryName}`
}

/** UTC day index so every visitor sees the same featured question on a given day. */
export function featuredQuestion(on = new Date()): QuestionSpec {
  const questions = allQuestions()
  const day = Math.floor(Date.UTC(on.getUTCFullYear(), on.getUTCMonth(), on.getUTCDate()) / 86_400_000)
  return questions[day % questions.length]!
}

/** The map defaults to the same-wording example so city picks can share one brand scale. */
export function mapQuestion(questionId?: string | null): QuestionSpec {
  if (questionId) {
    const named = questionById(questionId)
    if (named) return named
  }
  return questionById("example-oily-sunscreen") ?? featuredQuestion()
}

export function renderQuestionText(question: QuestionSpec, cityName?: string): string {
  if (question.kind !== "city-named") return question.text
  return question.text.replaceAll("{city}", cityName?.trim() || "your city")
}

export function citiesAttribution(): string {
  return loadCitiesFile().attribution
}
