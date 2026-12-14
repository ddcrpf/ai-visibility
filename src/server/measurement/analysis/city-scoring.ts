import type { EntitySpec } from "./entities"
import {
  citationPresence, hasLabels, inclusion, recommendation, shareOfVoice, topDomains, topNamed, type AnalyzedObservation, type Metric,
  type NameCount,
} from "./scoring-metrics"

/** One city's metrics across the targets that published. */
export type CityMetrics = {
  city: string
  observed: number
  brandInclusion: Metric
  competitorInclusion: Record<string, Metric>
  /** Recommended rates over labelled discovery answers; absent when the city has no labelled answer. */
  brandRecommended?: Metric
  competitorRecommended?: Record<string, Metric>
  citationPresence: Metric
  shareOfVoice: Metric
  topDomains: Array<{ domain: string; count: number }>
  /** Businesses named in this city's discovery answers besides the configured entities; absent before entities-v2. */
  discovered?: NameCount[]
}

function scoreCity(city: string, own: AnalyzedObservation[], brand: EntitySpec, competitors: readonly EntitySpec[]): CityMetrics {
  const discovery = own.filter((observation) => observation.input.questionKind === "discovery")
  return {
    city,
    observed: own.length,
    brandInclusion: inclusion(discovery, brand.id),
    competitorInclusion: Object.fromEntries(competitors.map((c) => [c.id, inclusion(discovery, c.id)])),
    ...(hasLabels(discovery) ? {
      brandRecommended: recommendation(discovery, brand.id),
      competitorRecommended: Object.fromEntries(competitors.map((c) => [c.id, recommendation(discovery, c.id)])),
    } : {}),
    citationPresence: citationPresence(own),
    shareOfVoice: shareOfVoice(discovery, brand.id),
    topDomains: topDomains(own),
    discovered: topNamed(discovery),
  }
}

/** Per-city metrics in plan order over observations of published targets; empty for runs without cities. */
export function scoreCities(
  cities: readonly string[],
  included: readonly AnalyzedObservation[],
  brand: EntitySpec,
  competitors: readonly EntitySpec[],
): CityMetrics[] {
  return cities.map((city) => scoreCity(city, included.filter((observation) => observation.input.city === city), brand, competitors))
}

/**
 * Equal-weight mean of the cities' rates, so a city with more successful answers does not outweigh another. Null when
 * any planned city has no discovery answers: a missing city keeps its weight instead of being averaged away.
 */
export function cityMean(values: readonly (number | null)[]): number | null {
  if (values.length === 0 || values.some((value) => value === null)) return null
  const mean = (values as number[]).reduce((sum, value) => sum + value, 0) / values.length
  return Math.round(mean * 10_000) / 10_000
}
