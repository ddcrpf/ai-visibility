import type { CityMetrics, Metric } from "@/server/measurement/analysis/scoring"
import { wilsonRange } from "@/server/measurement/analysis/scoring-metrics"
import { cityById } from "@/server/measurement/cities"

import type { CitySummary } from "./types"

const TOP_COMPETITORS = 3
const TOP_DOMAINS = 3
const TOP_DISCOVERED = 5

function percent(metric: Metric): number | null {
  return metric.value === null ? null : Math.round(metric.value * 100)
}

/** The recommended rate of a metric over labelled answers; undefined when nothing was labelled. */
export function recommendedSummary(metric: Metric | undefined): { recommended: { score: number; range: ReturnType<typeof wilsonRange>; answers: number; numerator: number; denominator: number } } | undefined {
  const score = metric ? percent(metric) : null
  return metric && score !== null ? { recommended: { score, range: wilsonRange(metric), answers: metric.denominator, numerator: metric.numerator, denominator: metric.denominator } } : undefined
}

export function cityName(id: string): string {
  return cityById(id)?.name ?? id
}

function topCompetitors(city: CityMetrics, names: Record<string, string>): CitySummary["competitors"] {
  return Object.entries(city.competitorInclusion)
    .map(([id, metric]) => ({ name: names[id] ?? id, coverage: percent(metric) }))
    .filter((entry): entry is { name: string; coverage: number } => entry.coverage !== null && entry.coverage > 0)
    .sort((a, b) => b.coverage - a.coverage || a.name.localeCompare(b.name))
    .slice(0, TOP_COMPETITORS)
}

/**
 * Evidence grouped by city: recommended when labelled, named as the secondary count, the configured competitors
 * assistants named there, the other businesses they recommended (absent on snapshots before entities-v2) and the
 * domains they cited.
 */
export function projectCities(cities: readonly CityMetrics[] | undefined, names: Record<string, string>): CitySummary[] {
  return (cities ?? []).map((city) => ({
    id: city.city,
    name: cityName(city.city),
    score: city.brandRecommended ? percent(city.brandRecommended) : null,
    range: city.brandRecommended ? wilsonRange(city.brandRecommended) : null,
    ...recommendedSummary(city.brandRecommended),
    named: { score: percent(city.brandInclusion), range: wilsonRange(city.brandInclusion), answers: city.brandInclusion.denominator, numerator: city.brandInclusion.numerator, denominator: city.brandInclusion.denominator },
    answers: city.brandInclusion.denominator,
    competitors: topCompetitors(city, names),
    alsoRecommended: (city.discovered ?? []).slice(0, TOP_DISCOVERED),
    domains: city.topDomains.slice(0, TOP_DOMAINS),
  }))
}
