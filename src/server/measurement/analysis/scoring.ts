import { createHash } from "node:crypto"
import { NO_ANSWER_SHOWN } from "../contracts"
import { cityMean, scoreCities, type CityMetrics } from "./city-scoring"
import { EXTRACTION_VERSION, type EntitySpec } from "./entities"
import { groupByIntent, type IntentGroup } from "./intent-breakdown"
import { estimateIndex, type IndexEstimate } from "./need-index"
import { LABELS_VERSION } from "./recommendation-judge"
import { POSITIONING_VERSION, describePositioning, type PositioningEntry } from "./positioning"
import {
  analyzeObservation,
  citationPresence,
  hasLabels,
  inclusion,
  metric,
  recommendation,
  shareOfVoice,
  topDomains,
  topNamed,
  type AnalyzedObservation,
  type Metric,
  type NameCount,
  type ObservationInput,
} from "./scoring-metrics"
import type { Place } from "./places"
import type { DefinitionQuestion, StudyDefinition } from "./study-definition"

export type { Metric, NameCount, ObservationInput } from "./scoring-metrics"
export type { Place } from "./places"
export type { CityMetrics } from "./city-scoring"
export type { IntentGroup, LostQuestion } from "./intent-breakdown"
export type { PositioningEntry, PositioningQuote } from "./positioning"
export type { AspectClaim } from "./verdicts"

export const SCORING_VERSION = "scoring-v1"
/**
 * Share of a target's planned discovery tasks that must be observed for its metrics to be published. The score is
 * computed over discovery answers, so recognition answers must not carry a target past the gate.
 */
export const COVERAGE_GATE = 0.6

export type TargetStatus = "published" | "insufficient-coverage" | "failed" | "unavailable"

export type TargetMetrics = {
  targetKey: string
  status: TargetStatus
  planned: number
  observed: number
  failed: number
  brandInclusion: Metric
  competitorInclusion: Record<string, Metric>
  /** Recommended rates over labelled discovery answers; absent when the target has no labelled answer. */
  brandRecommended?: Metric
  competitorRecommended?: Record<string, Metric>
  /**
   * Discovery searches where the surface showed an AI answer, over those collected. Present only when at least one
   * showed none (Google AI Overviews); every other rate of the target is over the answers that were shown.
   */
  answerShown?: Metric
  /**
   * The brand's score built need by need (see need-index.ts): the mean over wordings inside a need, then over needs,
   * then over cities, with a simulated range. The pooled rates above are counts, not this score. Present when the
   * definition's questions are given; `recommended` only when an answer is labelled.
   */
  brandIndex?: { named: IndexEstimate; recommended?: IndexEstimate }
  citationPresence: Metric
  shareOfVoice: Metric
  topDomains: Array<{ domain: string; count: number }>
  /** Businesses named in discovery answers besides the configured entities; absent before entities-v2. */
  discovered?: NameCount[]
}

export type EvidenceEntry = {
  taskId: string; targetKey: string; questionId: string; city?: string; mentioned: string[]; domains: string[]
  /** Absent before entities-v2. */
  places?: Place[]; named?: string[]
  /** Entity ids the answer's label marks recommended; absent when the answer is not labelled. */
  recommended?: string[]
}

export type ReportSnapshotPayload = {
  scoringVersion: "scoring-v1"
  extractionVersion: "entities-v1" | typeof EXTRACTION_VERSION
  label: "API-backed estimate"
  runId: string
  runStatus: "completed" | "partial"
  studyVersionId: string
  comparabilityKey: string
  brand: string
  market: string
  language: string
  generatedAt: string
  questionCount: number
  targets: TargetMetrics[]
  /** Per-city metrics over published targets; absent on runs planned without cities. */
  cities?: CityMetrics[]
  /**
   * brandInclusion is always the pooled fraction. With cities, cityMean is the equal-weight mean of the city rates and
   * is the headline; it is null when a planned city has no discovery answers. Snapshots before 2026-11-13 stored the
   * mean in brandInclusion.value and have no cityMean.
   */
  overall: {
    brandInclusion: Metric; includedTargets: string[]; cityMean?: number | null
    /** Pooled recommended rate and its equal-city mean; absent when no answer is labelled. */
    brandRecommended?: Metric; cityMeanRecommended?: number | null
  }
  /** Version of the recommendation labels behind the recommended rates; absent when no answer is labelled. */
  labelsVersion?: string
  evidence: EvidenceEntry[]
  /** Absent before positioning-v1, which added the intent breakdown and positioning evidence below. */
  positioningVersion?: typeof POSITIONING_VERSION
  /** Discovery answers of published targets by buyer intent and language; empty when no question has an intent. */
  intents?: IntentGroup[]
  /** How recognition answers (comparisons, branded questions) of published targets describe the brand. */
  positioning?: PositioningEntry[]
}

export type ScoreRunInput = {
  plannedByTarget: Record<string, number>
  /** Planned discovery tasks per target; without it the gate falls back to all planned tasks. */
  plannedDiscoveryByTarget?: Record<string, number>
  failedByTarget: Record<string, number>
  unavailable: string[]
  observations: ObservationInput[]
  brand: EntitySpec
  competitors: EntitySpec[]
  cities?: string[]
  /** The definition's questions; with them the run also gets the intent breakdown and positioning evidence. */
  questions?: readonly DefinitionQuestion[]
}

type TargetCounts = {
  planned: number; observed: number; failed: number; unavailable: boolean
  /** Planned and observed discovery tasks; undefined when the caller did not count them. */
  discovery?: { planned: number; observed: number }
}

function targetStatus({ planned, observed, unavailable, discovery }: TargetCounts): TargetStatus {
  if (unavailable && planned === 0 && observed === 0) return "unavailable"
  if (observed === 0) return "failed"
  const gated = discovery && discovery.planned > 0 ? discovery : { planned, observed }
  return gated.observed / gated.planned < COVERAGE_GATE ? "insufficient-coverage" : "published"
}

const wasShown = (observation: AnalyzedObservation) => observation.input.answerText !== NO_ANSWER_SHOWN

function brandIndex(discovery: AnalyzedObservation[], input: ScoreRunInput): Pick<TargetMetrics, "brandIndex"> {
  if (!input.questions) return {}
  const needOf = new Map(input.questions.map((question) => [question.id, question.intentId]))
  const cell = ({ input: { questionId, city } }: AnalyzedObservation) => ({
    need: needOf.get(questionId) ?? questionId, wording: questionId, ...(city === undefined ? {} : { city }),
  })
  const labelled = discovery.filter((observation) => observation.input.recommended !== undefined)
  const outcome = ({ input: { recommended, unclear } }: AnalyzedObservation) =>
    (unclear?.includes(input.brand.id) ? null : recommended?.includes(input.brand.id) ? 1 : 0)
  const named = estimateIndex(discovery.map((observation) => ({ ...cell(observation), score: observation.mentioned.includes(input.brand.id) ? 1 : 0 })))
  if (labelled.length === 0) return { brandIndex: { named } }
  return { brandIndex: { named, recommended: withholdUnlabelledNeeds(estimateIndex(labelled.map((observation) => ({ ...cell(observation), score: outcome(observation) }))), discovery, needOf, input.brand.id) } }
}

/** A city and need that was asked but never labelled has no decided answer, so the score stays unavailable. */
function withholdUnlabelledNeeds(
  recommended: IndexEstimate,
  discovery: AnalyzedObservation[],
  needOf: Map<string, string | undefined>,
  brandId: string,
): IndexEstimate {
  const decidedCells = new Set<string>()
  for (const observation of discovery) {
    if (observation.input.recommended === undefined || observation.input.unclear?.includes(brandId)) continue
    const need = needOf.get(observation.input.questionId) ?? observation.input.questionId
    decidedCells.add(`${observation.input.city ?? "all"}/${need}`)
  }
  const missing = [...recommended.missing]
  const byNeed = [...recommended.byNeed]
  for (const observation of discovery) {
    const need = needOf.get(observation.input.questionId) ?? observation.input.questionId
    const key = `${observation.input.city ?? "all"}/${need}`
    if (decidedCells.has(key)) continue
    if (!missing.includes(key)) missing.push(key)
    if (!byNeed.some((entry) => entry.need === need)) {
      byNeed.push({ need, value: null, decided: 0, undecided: 0, sum: 0 })
    }
  }
  if (missing.length === recommended.missing.length && byNeed.length === recommended.byNeed.length) return recommended
  return {
    ...recommended,
    value: null,
    range: null,
    ifUndecidedHigh: null,
    ifUndecidedLow: null,
    missing,
    byNeed,
  }
}

function scoreTarget(targetKey: string, counts: TargetCounts, collected: AnalyzedObservation[], input: ScoreRunInput): TargetMetrics {
  const analyzed = collected.filter(wasShown)
  const discovery = analyzed.filter((observation) => observation.input.questionKind === "discovery")
  const collectedDiscovery = collected.filter((observation) => observation.input.questionKind === "discovery").length
  const competitorInclusion = Object.fromEntries(input.competitors.map((c) => [c.id, inclusion(discovery, c.id)]))
  return {
    targetKey,
    status: targetStatus(counts),
    planned: counts.planned,
    observed: counts.observed,
    failed: counts.failed,
    brandInclusion: inclusion(discovery, input.brand.id),
    competitorInclusion,
    ...(hasLabels(discovery) ? {
      brandRecommended: recommendation(discovery, input.brand.id),
      competitorRecommended: Object.fromEntries(input.competitors.map((c) => [c.id, recommendation(discovery, c.id)])),
    } : {}),
    ...(analyzed.length < collected.length ? { answerShown: metric(discovery.length, collectedDiscovery) } : {}),
    ...brandIndex(discovery, input),
    citationPresence: citationPresence(analyzed),
    shareOfVoice: shareOfVoice(discovery, input.brand.id),
    topDomains: topDomains(analyzed),
    discovered: topNamed(discovery),
  }
}

function orderedTargetKeys(input: ScoreRunInput): string[] {
  return [...new Set([
    ...Object.keys(input.plannedByTarget),
    ...input.observations.map((observation) => observation.targetKey),
    ...input.unavailable,
  ])]
}

function overallOf(targets: readonly TargetMetrics[]): ReportSnapshotPayload["overall"] {
  const included = targets.filter((target) => target.status === "published")
  const numerator = included.reduce((sum, target) => sum + target.brandInclusion.numerator, 0)
  const denominator = included.reduce((sum, target) => sum + target.brandInclusion.denominator, 0)
  return { brandInclusion: metric(numerator, denominator), includedTargets: included.map((target) => target.targetKey) }
}

function toEvidence({ input, mentioned, domains, places, named }: AnalyzedObservation): EvidenceEntry {
  const city = input.city === undefined ? {} : { city: input.city }
  const recommended = input.recommended === undefined ? {} : { recommended: input.recommended }
  return { taskId: input.taskId, targetKey: input.targetKey, questionId: input.questionId, ...city, mentioned, domains, places, named, ...recommended }
}

function withCities(
  input: ScoreRunInput, included: AnalyzedObservation[], overall: ReportSnapshotPayload["overall"],
): Pick<ReportSnapshotPayload, "cities" | "overall"> {
  const discovery = included.filter((observation) => observation.input.questionKind === "discovery")
  const labelled = hasLabels(discovery)
  const pooled = labelled ? { ...overall, brandRecommended: recommendation(discovery, input.brand.id) } : overall
  if (!input.cities?.length) return { overall: pooled }
  const cities = scoreCities(input.cities, included, input.brand, input.competitors)
  return {
    cities,
    overall: {
      ...pooled,
      cityMean: cityMean(cities.map((city) => city.brandInclusion.value)),
      ...(labelled ? { cityMeanRecommended: cityMean(cities.map((city) => city.brandRecommended?.value ?? null)) } : {}),
    },
  }
}

function withPositioning(
  input: ScoreRunInput, included: AnalyzedObservation[],
): Pick<ReportSnapshotPayload, "positioningVersion" | "intents" | "positioning"> {
  if (!input.questions) return {}
  return {
    positioningVersion: POSITIONING_VERSION,
    intents: groupByIntent(included, input.questions, input.brand, input.competitors),
    positioning: describePositioning(included, input.questions, input.brand, input.competitors),
  }
}

type ScoredRun = Pick<
  ReportSnapshotPayload, "targets" | "cities" | "overall" | "evidence" | "positioningVersion" | "intents" | "positioning"
>

export function scoreRun(input: ScoreRunInput): ScoredRun {
  const entities = [input.brand, ...input.competitors]
  const analyzed = input.observations.map((observation) => analyzeObservation(observation, entities))
  const unavailable = new Set(input.unavailable)
  const targets = orderedTargetKeys(input).map((targetKey) => {
    const own = analyzed.filter((observation) => observation.input.targetKey === targetKey)
    const plannedDiscovery = input.plannedDiscoveryByTarget?.[targetKey]
    const counts = {
      planned: input.plannedByTarget[targetKey] ?? 0,
      observed: own.length,
      failed: input.failedByTarget[targetKey] ?? 0,
      unavailable: unavailable.has(targetKey),
      ...(plannedDiscovery === undefined ? {} : {
        discovery: { planned: plannedDiscovery, observed: own.filter((o) => o.input.questionKind === "discovery").length },
      }),
    }
    return scoreTarget(targetKey, counts, own, input)
  })
  const overall = overallOf(targets)
  const publishedKeys = new Set(overall.includedTargets)
  const shown = analyzed.filter(wasShown)
  const included = shown.filter((item) => publishedKeys.has(item.input.targetKey))
  return {
    targets,
    ...withCities(input, included, overall),
    evidence: shown.map(toEvidence),
    ...withPositioning(input, included),
  }
}

/** The collection method of one measured target, as frozen in the run plan. */
export type ComparableTarget = { key: string; connectorId: string; connectorVersion: string; model?: string | null; sourceClass?: string }

function sha256(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex")
}

function uniqueSortedBy<T>(items: readonly T[], id: (item: T) => string): T[] {
  const byId = new Map<string, T>()
  for (const item of items) if (!byId.has(id(item))) byId.set(id(item), item)
  return [...byId.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, item]) => item)
}

function questionSetHash(definition: StudyDefinition): string {
  const questions = uniqueSortedBy(definition.questions, (question) => question.id)
  return sha256(questions.map(({ id, text, kind }) => ({ id, text, kind })))
}

function normalizedTerm(value: string): string {
  return value.normalize("NFC").trim().toLowerCase()
}

function entityIdentity(entity: { name: string; aliases: readonly string[] }): { name: string; aliases: string[] } {
  return { name: normalizedTerm(entity.name), aliases: [...new Set(entity.aliases.map(normalizedTerm))].sort() }
}

/** The brand and competitor names and aliases that drive entity matching; case-, order- and whitespace-insensitive. */
function entitySetHash(definition: StudyDefinition): string {
  const competitors = uniqueSortedBy(definition.competitors.map(entityIdentity), (entity) => JSON.stringify(entity))
  return sha256({ brand: entityIdentity(definition.brand), competitors })
}

/**
 * sha256 over everything that must match for two snapshots to be compared: brand and competitor specs, market, language,
 * cities, collection method and model per target, repetitions, question wording and kind, scoring, extraction and
 * labels versions. Order-insensitive.
 * Cities enter the hash only when present, so keys of runs planned without cities are unchanged.
 */
export function comparabilityKey(definition: StudyDefinition, targets: readonly ComparableTarget[], scoringVersion: string): string {
  return sha256({
    ...(definition.cities ? { cities: [...new Set(definition.cities)].sort() } : {}),
    entitySetHash: entitySetHash(definition),
    extractionVersion: EXTRACTION_VERSION,
    labelsVersion: LABELS_VERSION,
    language: definition.language,
    market: definition.market,
    questionSetHash: questionSetHash(definition),
    repetitions: definition.repetitions,
    scoringVersion,
    targets: uniqueSortedBy(targets, (target) => target.key)
      .map(({ key, connectorId, connectorVersion, model, sourceClass }) => ({
        key, connectorId, connectorVersion, model: model ?? null, sourceClass: sourceClass ?? null,
      })),
  })
}
