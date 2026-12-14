import { BEAUTY } from "./categories/beauty"
import { EDTECH } from "./categories/edtech"
import { FINTECH } from "./categories/fintech"
import { GENERIC } from "./categories/generic"
import { PHARMACY } from "./categories/pharmacy"
import { QUICK_COMMERCE } from "./categories/quick-commerce"
import {
  BUYER_INTENTS, type BuyerIntent, type CategoryLibrary, type GeneratedQuestion, type LibraryInput, type QuestionLanguage,
  type QuestionTemplate,
} from "./types"

export const CATEGORIES: readonly CategoryLibrary[] = [PHARMACY, FINTECH, BEAUTY, EDTECH, QUICK_COMMERCE, GENERIC]
export const GENERIC_CATEGORY_ID = GENERIC.id

/** Default selection per intent: 11 questions, inside the 8-12 a report should start with. */
const DEFAULT_PER_INTENT: Record<BuyerIntent, number> = { discovery: 3, "use-case": 2, comparison: 2, "trust-price": 2, local: 2 }
const MAX_PER_INTENT = 8
const MAX_SLOT_VALUES = 3
const MAX_SLOT_LENGTH = 80

type Slot = "competitor" | "useCase" | "audience"
const SLOTS: readonly Slot[] = ["competitor", "useCase", "audience"]

export function categoryById(id: string): CategoryLibrary | null {
  return CATEGORIES.find((category) => category.id === id) ?? null
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/** Word-boundary, case-insensitive check that the text names any of the given names. */
export function namesAny(text: string, names: readonly string[]): boolean {
  return names.map((name) => name.trim()).filter(Boolean).some((name) =>
    new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(name)}(?![\\p{L}\\p{N}])`, "iu").test(text))
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/[?.!]+$/, "").replace(/\s+/g, " ").trim()
}

/** Trimmed, length-bounded, case-insensitively distinct values, at most MAX_SLOT_VALUES. */
function cleanValues(values: readonly string[]): string[] {
  const seen = new Set<string>()
  const kept: string[] = []
  for (const raw of values) {
    const value = raw.replace(/\s+/g, " ").trim()
    if (!value || value.length > MAX_SLOT_LENGTH || seen.has(value.toLowerCase())) continue
    seen.add(value.toLowerCase())
    kept.push(value)
  }
  return kept.slice(0, MAX_SLOT_VALUES)
}

function slug(value: string, index: number): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || `v${index + 1}`
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function fill(template: string, values: Record<string, string>): string {
  return capitalize(template.replace(/\{(brand|competitor|useCase|audience|category)\}/g, (_, name: string) => values[name] ?? ""))
}

/** round is the slot value index, so every template gets its first value in before any template gets a second. */
type Expansion = { intentId: string; values: Record<string, string>; round: number }

function expand(template: QuestionTemplate, category: CategoryLibrary, base: Record<string, string>, slots: Record<Slot, string[]>): Expansion[] {
  const id = `${category.id}.${template.id}`
  if (template.en.includes("{category}") && !base.category) return []
  if (template.en.includes("{brand}") && !base.brand) return []
  const slot = SLOTS.find((name) => template.en.includes(`{${name}}`))
  if (!slot) return [{ intentId: id, values: base, round: 0 }]
  return slots[slot].map((value, index) => ({ intentId: `${id}:${slug(value, index)}`, values: { ...base, [slot]: value }, round: index }))
}

function variants(template: QuestionTemplate, expansion: Expansion, hinglish: boolean): GeneratedQuestion[] {
  const kind = template.en.includes("{brand}") ? "recognition" : "discovery"
  const wordings: Array<[QuestionLanguage, string]> = hinglish ? [["en", template.en], ["hi-Latn", template.hi]] : [["en", template.en]]
  return wordings.map(([language, wording]) => ({
    key: `${expansion.intentId}|${language}`, intentId: expansion.intentId, intent: template.intent, language, kind,
    text: fill(wording, expansion.values), selected: false,
  }))
}

/** Drops repeated wordings and any unbranded question whose filled text still names the brand (for example via a use case). */
function keepDistinctOrganic(questions: GeneratedQuestion[], brand: string): GeneratedQuestion[] {
  const seen = new Set<string>()
  return questions.filter((question) => {
    const normalized = normalize(question.text)
    if (seen.has(normalized)) return false
    seen.add(normalized)
    return question.kind === "recognition" || !namesAny(question.text, [brand])
  })
}

/**
 * Deterministic buyer-intent questions for a brand. Returns every candidate grouped in intent order, at most
 * MAX_PER_INTENT per intent, with a default selection of about 11. Local wordings keep the {city} placeholder.
 */
export function generateQuestions(input: LibraryInput): GeneratedQuestion[] {
  const category = categoryById(input.categoryId) ?? GENERIC
  const brand = input.brand.trim()
  const base: Record<string, string> = { brand, category: input.categoryLabel?.trim() ?? "" }
  const useCases = cleanValues(input.useCases)
  const slots: Record<Slot, string[]> = {
    competitor: cleanValues(input.competitors),
    useCase: useCases.length > 0 ? useCases : [...category.defaultUseCases],
    audience: cleanValues(input.audiences),
  }
  const candidates = category.templates
    .flatMap((template) => expand(template, category, base, slots).map((expansion) => ({ template, expansion })))
    .sort((a, b) => a.expansion.round - b.expansion.round)
    .flatMap(({ template, expansion }) => variants(template, expansion, input.hinglish))
  const distinct = keepDistinctOrganic(candidates, brand)
  return BUYER_INTENTS.flatMap((intent) =>
    distinct.filter((question) => question.intent === intent).slice(0, MAX_PER_INTENT)
      .map((question, index) => ({ ...question, selected: index < DEFAULT_PER_INTENT[intent] })))
}
