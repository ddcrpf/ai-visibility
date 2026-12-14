import { BUYER_INTENTS, QUESTION_LANGUAGES, type BuyerIntent, type QuestionLanguage } from "../../../lib/question-library/types"
import { nameKey } from "./discovered-names"
import type { EntitySpec } from "./entities"
import { questionAsAsked } from "./positioning"
import { metric, type AnalyzedObservation, type Metric, type NameCount } from "./scoring-metrics"
import type { DefinitionQuestion } from "./study-definition"

const MAX_LOST_QUESTIONS = 3
const MAX_NAMED_INSTEAD = 3

/** A question the brand lost: absent from answers that named a competitor instead. */
export type LostQuestion = {
  questionId: string
  /** As asked, with the first losing city filled in. */
  question: string
  lostAnswers: number
  cities: string[]
  namedInstead: string[]
}

/** Discovery answers of one buyer intent and wording language. */
export type IntentGroup = {
  intent: BuyerIntent
  language: QuestionLanguage
  brandInclusion: Metric
  /** The configured competitor or discovered business named in the most answers of this group. */
  topCompetitor: NameCount | null
  lostAnswers: number
  lost: LostQuestion[]
}

type Tagged = { observation: AnalyzedObservation; question: DefinitionQuestion; rivals: string[] }

/** Competitors this answer named: configured ones by display name, then discovered businesses, one per name key. */
function rivalsNamed(observation: AnalyzedObservation, brand: EntitySpec, competitors: readonly EntitySpec[]): string[] {
  const configured = competitors.filter((competitor) => observation.mentioned.includes(competitor.id)).map((competitor) => competitor.name)
  const byKey = new Map<string, string>()
  for (const name of [...configured, ...observation.named]) if (name !== brand.name && !byKey.has(nameKey(name))) byKey.set(nameKey(name), name)
  return [...byKey.values()]
}

function rankNames(lists: readonly string[][]): NameCount[] {
  const counts = new Map<string, NameCount>()
  for (const name of lists.flat()) {
    const entry = counts.get(nameKey(name))
    if (entry) entry.count += 1
    else counts.set(nameKey(name), { name, count: 1 })
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
}

function lostQuestions(lost: readonly Tagged[]): LostQuestion[] {
  const byQuestion = new Map<string, Tagged[]>()
  for (const item of lost) byQuestion.set(item.question.id, [...(byQuestion.get(item.question.id) ?? []), item])
  return [...byQuestion.values()]
    .map((items) => {
      const cities = [...new Set(items.flatMap((item) => item.observation.input.city ?? []))]
      return {
        questionId: items[0].question.id,
        question: questionAsAsked(items[0].question.text, cities[0]),
        lostAnswers: items.length,
        cities,
        namedInstead: rankNames(items.map((item) => item.rivals)).slice(0, MAX_NAMED_INSTEAD).map((entry) => entry.name),
      }
    })
    .sort((a, b) => b.lostAnswers - a.lostAnswers)
    .slice(0, MAX_LOST_QUESTIONS)
}

function intentGroup(intent: BuyerIntent, language: QuestionLanguage, items: readonly Tagged[], brand: EntitySpec): IntentGroup {
  const lost = items.filter((item) => !item.observation.mentioned.includes(brand.id) && item.rivals.length > 0)
  return {
    intent,
    language,
    brandInclusion: metric(items.filter((item) => item.observation.mentioned.includes(brand.id)).length, items.length),
    topCompetitor: rankNames(items.map((item) => item.rivals))[0] ?? null,
    lostAnswers: lost.length,
    lost: lostQuestions(lost),
  }
}

/**
 * Discovery answers grouped by the question's buyer intent and wording language, in library order. Questions without
 * an intent (written before the question library) are left out. Counts are pooled across cities and assistants.
 */
export function groupByIntent(
  observations: readonly AnalyzedObservation[],
  questions: readonly DefinitionQuestion[],
  brand: EntitySpec,
  competitors: readonly EntitySpec[],
): IntentGroup[] {
  const byId = new Map(questions.map((question) => [question.id, question]))
  const tagged = observations.flatMap((observation) => {
    const question = byId.get(observation.input.questionId)
    if (!question?.intent || observation.input.questionKind !== "discovery") return []
    return [{ observation, question, rivals: rivalsNamed(observation, brand, competitors) }]
  })
  return BUYER_INTENTS.flatMap((intent) => QUESTION_LANGUAGES.flatMap((language) => {
    const items = tagged.filter((item) => item.question.intent === intent && (item.question.language ?? "en") === language)
    return items.length === 0 ? [] : [intentGroup(intent, language, items, brand)]
  }))
}
