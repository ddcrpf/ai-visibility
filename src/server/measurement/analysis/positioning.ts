import { CITY_PLACEHOLDER } from "../../../lib/question-library/types"
import { cityById } from "../cities"
import { answerSentences, type AnswerSentence } from "./answer-sentences"
import { findMentions, type EntitySpec } from "./entities"
import type { AnalyzedObservation } from "./scoring-metrics"
import type { DefinitionQuestion } from "./study-definition"
import { answerLean, findAspects, findVerdicts, type AspectClaim } from "./verdicts"

/** Version of the deterministic quote, verdict and aspect extraction; outside the comparability key (no metric uses it). */
export const POSITIONING_VERSION = "positioning-v1"

const MAX_QUOTES = 2
const MAX_QUOTE_LENGTH = 240
const QUOTE_LEAD = 80
const MAX_LINKS = 2

export type PositioningQuote = { text: string; links: string[] }

/** How one recognition answer (comparison or branded question) describes the brand. */
export type PositioningEntry = {
  taskId: string
  targetKey: string
  questionId: string
  /** The question as asked, with the task's city filled in. */
  question: string
  city?: string
  probe: "comparison" | "brand"
  /** Comparisons only. lean is null when the answer gives no clear, unconditional verdict. */
  verdict?: { lean: { entityId: string; name: string; isBrand: boolean } | null; phrase: string | null }
  /** At most two prose sentences naming the brand, trimmed. */
  quotes: PositioningQuote[]
  aspects: Array<AspectClaim & { isBrand: boolean }>
}

export function questionAsAsked(text: string, city: string | undefined): string {
  const name = city === undefined ? undefined : cityById(city)?.name
  return name === undefined ? text : text.replaceAll(CITY_PLACEHOLDER, name)
}

function trimAround(text: string, index: number): string {
  if (text.length <= MAX_QUOTE_LENGTH) return text
  let start = Math.max(0, Math.min(index - QUOTE_LEAD, text.length - MAX_QUOTE_LENGTH))
  if (start > 0) start = text.indexOf(" ", start) + 1
  let end = Math.min(text.length, start + MAX_QUOTE_LENGTH)
  if (end < text.length) end = text.lastIndexOf(" ", end)
  return `${start > 0 ? "…" : ""}${text.slice(start, end).trim()}${end < text.length ? "…" : ""}`
}

/** Brand sentences, those carrying the verdict phrase first. */
function quotesFor(sentences: readonly AnswerSentence[], brand: EntitySpec, verdictPhrase: string | null): PositioningQuote[] {
  const naming = sentences.flatMap((sentence) => {
    const mention = findMentions(sentence.text, [brand])[0]
    return mention ? [{ sentence, index: mention.firstIndex }] : []
  })
  const ranked = verdictPhrase === null
    ? naming
    : [...naming].sort((a, b) => Number(b.sentence.text.includes(verdictPhrase)) - Number(a.sentence.text.includes(verdictPhrase)))
  return ranked.slice(0, MAX_QUOTES).map(({ sentence, index }) => ({
    text: trimAround(sentence.text, index),
    links: sentence.links.slice(0, MAX_LINKS),
  }))
}

function verdictOf(
  sentences: readonly AnswerSentence[], brand: EntitySpec, entities: readonly EntitySpec[],
): NonNullable<PositioningEntry["verdict"]> {
  const lean = answerLean(sentences.flatMap((sentence) => findVerdicts(sentence.text, entities)))
  const entity = lean === null ? undefined : entities.find((candidate) => candidate.id === lean.entityId)
  if (!lean || !entity) return { lean: null, phrase: null }
  return { lean: { entityId: entity.id, name: entity.name, isBrand: entity.id === brand.id }, phrase: lean.phrase }
}

function positioningEntry(
  observation: AnalyzedObservation, question: DefinitionQuestion, brand: EntitySpec, entities: readonly EntitySpec[],
): PositioningEntry {
  const { input } = observation
  const sentences = answerSentences(input.answerText)
  const probe = question.intent === "comparison" ? "comparison" : "brand"
  const verdict = probe === "comparison" ? verdictOf(sentences, brand, entities) : undefined
  // One claim per entity, polarity and aspect per answer, so "recurring" counts answers, not sentences.
  const aspects = [...new Map(sentences.flatMap((sentence) => findAspects(sentence.text, entities))
    .map((claim) => [`${claim.entityId}|${claim.polarity}|${claim.aspect}`, claim] as const)).values()]
  return {
    taskId: input.taskId,
    targetKey: input.targetKey,
    questionId: input.questionId,
    question: questionAsAsked(question.text, input.city),
    ...(input.city === undefined ? {} : { city: input.city }),
    probe,
    ...(verdict ? { verdict } : {}),
    quotes: quotesFor(sentences, brand, verdict?.phrase ?? null),
    aspects: aspects.map((aspect) => ({ ...aspect, isBrand: aspect.entityId === brand.id })),
  }
}

/** Evidence from every recognition answer: no model calls, only the answer's own sentences. */
export function describePositioning(
  observations: readonly AnalyzedObservation[],
  questions: readonly DefinitionQuestion[],
  brand: EntitySpec,
  competitors: readonly EntitySpec[],
): PositioningEntry[] {
  const byId = new Map(questions.map((question) => [question.id, question]))
  return observations.flatMap((observation) => {
    const question = byId.get(observation.input.questionId)
    if (!question || question.kind !== "recognition") return []
    return [positioningEntry(observation, question, brand, [brand, ...competitors])]
  })
}
