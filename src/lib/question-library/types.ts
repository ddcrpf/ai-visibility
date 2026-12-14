/** What the buyer is trying to do when asking. Only comparison questions are allowed to name the brand. */
export const BUYER_INTENTS = ["discovery", "use-case", "comparison", "trust-price", "local"] as const
export type BuyerIntent = (typeof BUYER_INTENTS)[number]

export const INTENT_LABELS: Record<BuyerIntent, string> = {
  discovery: "Discovery",
  "use-case": "Use case and problem",
  comparison: "Comparison",
  "trust-price": "Trust and price",
  local: "Local and fast delivery",
}

/** "hi-Latn" is Hinglish: Hindi-English mix written in Roman script. */
export const QUESTION_LANGUAGES = ["en", "hi-Latn"] as const
export type QuestionLanguage = (typeof QUESTION_LANGUAGES)[number]

/** Kept in the stored question text and replaced with each task's city name when the run is planned. */
export const CITY_PLACEHOLDER = "{city}"

/**
 * A question template. Placeholders: {city} (kept until planning), {brand}, {competitor}, {useCase}, {audience}
 * and {category} (generic fallback only). A template naming {brand} is a recognition probe, never discovery.
 */
export interface QuestionTemplate {
  id: string
  intent: BuyerIntent
  en: string
  /** Hinglish wording of the same buyer need. */
  hi: string
}

export interface CategoryLibrary {
  id: string
  label: string
  /** Used when the customer enters no use cases. */
  defaultUseCases: readonly string[]
  templates: readonly QuestionTemplate[]
}

export interface LibraryInput {
  categoryId: string
  /** What the brand sells, in plain words; required by the generic fallback ("running shoes"). */
  categoryLabel?: string
  brand: string
  competitors: readonly string[]
  useCases: readonly string[]
  audiences: readonly string[]
  hinglish: boolean
}

export interface GeneratedQuestion {
  /** Stable across regenerations, so a customer's edits survive changes to other inputs. */
  key: string
  /** Groups the English and Hinglish wordings of one need for one slot value. */
  intentId: string
  intent: BuyerIntent
  language: QuestionLanguage
  kind: "discovery" | "recognition"
  text: string
  selected: boolean
}
