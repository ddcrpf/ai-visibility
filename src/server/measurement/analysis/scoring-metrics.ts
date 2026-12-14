import { normalizeCitation } from "./citations"
import { findDiscoveredNames, nameKey } from "./discovered-names"
import { findMentions, type EntitySpec } from "./entities"
import { isMapLink, placeFromLink, type Place } from "./places"

export type Metric = { numerator: number; denominator: number; value: number | null }

export type ObservationInput = {
  taskId: string
  targetKey: string
  questionId: string
  questionKind: "discovery" | "recognition"
  /** The task's launch-list city id; absent for runs planned without cities. */
  city?: string
  answerText: string
  citations: { url: string; title: string }[]
  /** Entity ids the answer recommends, from its stored label; absent when the answer is not labelled. */
  recommended?: string[]
  /** Entity ids whose label is undecided; they leave that entity's recommended rate instead of counting as "no". */
  unclear?: string[]
}

/** One observation reduced to the derived facts scoring uses; no answer text or titles survive. */
export type AnalyzedObservation = {
  input: ObservationInput
  mentioned: string[]
  /** Cited domains, excluding Google Maps links (those are places). */
  domains: string[]
  places: Place[]
  /** Businesses the answer named that are not the brand or a configured competitor. */
  named: string[]
}

export type NameCount = { name: string; count: number }

const TOP_DOMAIN_LIMIT = 10
const TOP_NAMED_LIMIT = 10

export function metric(numerator: number, denominator: number): Metric {
  const value = denominator === 0 ? null : Math.round((numerator / denominator) * 10_000) / 10_000
  return { numerator, denominator, value }
}

export type RateRange = { low: number; high: number }

/**
 * Wilson 95% range of a rate, in percent to one decimal; null without answers. It treats the answers as independent
 * draws at one rate, so it is the least uncertainty the counts allow, not the whole of it.
 */
export function wilsonRange({ numerator, denominator }: Metric): RateRange | null {
  if (denominator === 0) return null
  const z = 1.96
  const rate = numerator / denominator
  const scale = 1 + z ** 2 / denominator
  const center = (rate + z ** 2 / (2 * denominator)) / scale
  const half = (z * Math.sqrt((rate * (1 - rate)) / denominator + z ** 2 / (4 * denominator ** 2))) / scale
  const percent = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 1000) / 10
  return { low: percent(center - half), high: percent(center + half) }
}

function distinctDomains(citations: ObservationInput["citations"]): string[] {
  const domains = citations.filter((citation) => !isMapLink(citation.url)).map((citation) => normalizeCitation(citation.url)?.domain)
  return [...new Set(domains.filter((domain): domain is string => Boolean(domain)))]
}

function distinctPlaces(citations: ObservationInput["citations"]): Place[] {
  const byKey = new Map<string, Place>()
  for (const place of citations.map((citation) => placeFromLink(citation.url))) {
    if (place && !byKey.has(nameKey(place.name))) byKey.set(nameKey(place.name), place)
  }
  return [...byKey.values()]
}

export function analyzeObservation(input: ObservationInput, entities: readonly EntitySpec[]): AnalyzedObservation {
  const mentioned = findMentions(input.answerText, entities).map((mention) => mention.entityId)
  return {
    input,
    mentioned,
    domains: distinctDomains(input.citations),
    places: distinctPlaces(input.citations),
    named: findDiscoveredNames(input.answerText, input.citations, entities),
  }
}

function countMentioning(observations: readonly AnalyzedObservation[], entityId: string): number {
  return observations.filter((observation) => observation.mentioned.includes(entityId)).length
}

export function inclusion(discovery: readonly AnalyzedObservation[], entityId: string): Metric {
  return metric(countMentioning(discovery, entityId), discovery.length)
}

/** Share of decided discovery answers that recommend the entity; unlabelled and unclear answers are not in the denominator. */
export function recommendation(discovery: readonly AnalyzedObservation[], entityId: string): Metric {
  const labelled = discovery.filter((observation) => observation.input.recommended !== undefined && !observation.input.unclear?.includes(entityId))
  return metric(labelled.filter((observation) => observation.input.recommended?.includes(entityId)).length, labelled.length)
}

export function hasLabels(observations: readonly AnalyzedObservation[]): boolean {
  return observations.some((observation) => observation.input.recommended !== undefined)
}

export function shareOfVoice(discovery: readonly AnalyzedObservation[], brandId: string): Metric {
  const mentions = discovery.reduce((sum, observation) => sum + observation.mentioned.length, 0)
  return metric(countMentioning(discovery, brandId), mentions)
}

export function citationPresence(observations: readonly AnalyzedObservation[]): Metric {
  return metric(observations.filter((observation) => observation.domains.length > 0).length, observations.length)
}

export function topDomains(observations: readonly AnalyzedObservation[]): Array<{ domain: string; count: number }> {
  const counts = new Map<string, number>()
  for (const domain of observations.flatMap((observation) => observation.domains)) {
    counts.set(domain, (counts.get(domain) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([domain, count]) => ({ domain, count }))
    .sort((a, b) => b.count - a.count || (a.domain < b.domain ? -1 : a.domain > b.domain ? 1 : 0))
    .slice(0, TOP_DOMAIN_LIMIT)
}

/** Discovered names ranked by how many answers named them; the first spelling seen is the one shown. */
export function topNamed(observations: readonly AnalyzedObservation[]): NameCount[] {
  const counts = new Map<string, NameCount>()
  for (const name of observations.flatMap((observation) => observation.named)) {
    const entry = counts.get(nameKey(name))
    if (entry) entry.count += 1
    else counts.set(nameKey(name), { name, count: 1 })
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .slice(0, TOP_NAMED_LIMIT)
}
