import type { Metric, ReportSnapshotPayload, TargetMetrics } from "@/server/measurement/analysis/scoring"

import { cityMean } from "@/server/measurement/analysis/city-scoring"
import { wilsonRange } from "@/server/measurement/analysis/scoring-metrics"

import { cityName, projectCities, recommendedSummary } from "./city-projection"
import { projectIntents } from "./intent-projection"
import { projectPositioning } from "./positioning-projection"
import type {
  CitationSummary,
  CompetitorSummary,
  ReportFilters,
  SourceSummary,
  SurfaceId,
  SurfaceSummary,
  VisibilityReport,
} from "./types"

export type CompetitorNames = Record<string, string>

const GOOGLE_EXPLANATION = "No approved answer-level source yet"

const MEASURED_SURFACES: Array<{ id: SurfaceId; targetKey: string; label: string }> = [
  { id: "chatgpt", targetKey: "openai-web-search", label: "OpenAI API (web search) · estimate" },
  { id: "claude", targetKey: "anthropic-web-search", label: "Anthropic API (web search) · estimate" },
]

const GOOGLE_SURFACE = { id: "google-ai-overviews" as const, label: "Google AI Overviews" }
const MARKETS: Record<string, ReportFilters["market"]> = {
  US: "united-states",
  IN: "india",
  DE: "germany",
  GB: "united-kingdom",
}
const LANGUAGES: Record<string, ReportFilters["language"]> = {
  en: "english",
  hi: "hindi",
  de: "german",
  es: "spanish",
}
const SURFACE_ORDER: SurfaceId[] = ["chatgpt", "google-ai-overviews", "claude"]

function snapshotScope(payload: ReportSnapshotPayload, filters: ReportFilters) {
  const market = MARKETS[payload.market]
  const language = LANGUAGES[payload.language]
  const notes = [
    market ? null : `Market code "${payload.market}" has no filter label; shown as Global.`,
    language ? null : `Language code "${payload.language}" has no filter label; shown as English.`,
  ].filter((note): note is string => note !== null)
  return {
    scope: { period: filters.period, surfaces: [...filters.surfaces], market: market ?? "global", language: language ?? "english" },
    notes,
  }
}

function percent(metric: Metric): number | null {
  return metric.value === null ? null : Math.round(metric.value * 100)
}

function pool(metrics: Metric[]): Metric {
  const numerator = metrics.reduce((sum, metric) => sum + metric.numerator, 0)
  const denominator = metrics.reduce((sum, metric) => sum + metric.denominator, 0)
  return { numerator, denominator, value: denominator === 0 ? null : numerator / denominator }
}

/** Headline rate: the equal-city mean when the snapshot has one, else the pooled fraction. */
function headlineValue(payload: ReportSnapshotPayload): number | null {
  const { cityMean: mean, brandInclusion } = payload.overall
  return mean === undefined ? brandInclusion.value : mean
}

function headlineScore(payload: ReportSnapshotPayload): number | null {
  const value = headlineValue(payload)
  return value === null ? null : Math.round(value * 100)
}

/** A rival's rate by the same estimator as the brand's headline. */
function rivalCoverage(payload: ReportSnapshotPayload, id: string, pooled: Metric): number | null {
  if (payload.overall.cityMean === undefined || !payload.cities) return percent(pooled)
  const mean = cityMean(payload.cities.map((city) => city.competitorInclusion[id]?.value ?? null))
  return mean === null ? null : Math.round(mean * 100)
}

function unpublishedExplanation(target: TargetMetrics): string {
  if (target.status === "insufficient-coverage") {
    return `Not enough successful answers to publish (observed ${target.observed} of ${target.planned})`
  }
  if (target.status === "failed") return `Target failed: no successful answers (observed ${target.observed} of ${target.planned})`
  return "Target unavailable for this run"
}

function measuredSurface(
  spec: (typeof MEASURED_SURFACES)[number],
  target: TargetMetrics | undefined,
): SurfaceSummary {
  const base = { id: spec.id, label: spec.label, scoreChange: null }
  if (!target) {
    return { ...base, score: null, mentions: 0, availability: "unavailable", explanation: "Not measured in this report" }
  }
  if (target.status !== "published") {
    return { ...base, score: null, mentions: 0, availability: "unavailable", explanation: unpublishedExplanation(target) }
  }
  return {
    ...base,
    score: percent(target.brandInclusion),
    range: wilsonRange(target.brandInclusion),
    ...recommendedSummary(target.brandRecommended),
    mentions: target.brandInclusion.numerator,
    availability: "available",
  }
}

function projectSurfaces(payload: ReportSnapshotPayload, selected: SurfaceId[]): SurfaceSummary[] {
  const byKey = new Map(payload.targets.map((target) => [target.targetKey, target]))
  const all: SurfaceSummary[] = [
    ...MEASURED_SURFACES.map((spec) => measuredSurface(spec, byKey.get(spec.targetKey))),
    {
      id: GOOGLE_SURFACE.id,
      label: GOOGLE_SURFACE.label,
      score: null,
      scoreChange: null,
      mentions: 0,
      availability: "unavailable",
      explanation: GOOGLE_EXPLANATION,
    },
  ]
  return SURFACE_ORDER.filter((id) => selected.includes(id)).map((id) => all.find((surface) => surface.id === id)!)
}

function publishedTargets(payload: ReportSnapshotPayload): TargetMetrics[] {
  return payload.targets.filter((target) => target.status === "published")
}

function projectCompetitors(payload: ReportSnapshotPayload, names: CompetitorNames): CompetitorSummary[] {
  const published = publishedTargets(payload)
  const brandInclusion = payload.overall.brandInclusion
  const brandShare = pool(published.map((target) => target.shareOfVoice))
  const brand = {
    brand: payload.brand,
    coverage: headlineScore(payload),
    mentions: brandInclusion.value === null ? null : brandInclusion.numerator,
    shareOfVoice: brandShare.value === null ? null : Number((brandShare.value * 100).toFixed(1)),
    isCurrentBrand: true,
  }
  const ids = [...new Set(published.flatMap((target) => Object.keys(target.competitorInclusion)))]
  const rivals = ids.map((id) => {
    const pooled = pool(published.map((target) => target.competitorInclusion[id]).filter(Boolean))
    return {
      brand: names[id] ?? id,
      coverage: rivalCoverage(payload, id, pooled),
      mentions: pooled.value === null ? null : pooled.numerator,
      shareOfVoice: null,
      isCurrentBrand: false,
    }
  })
  return [brand, ...rivals]
    .sort((a, b) => (b.coverage ?? -1) - (a.coverage ?? -1) || Number(b.isCurrentBrand) - Number(a.isCurrentBrand))
    .map((entry, index) => ({ ...entry, rank: index + 1, positiveFraming: null, sentiment: null }))
}

function targetLabel(targetKey: string): string {
  return MEASURED_SURFACES.find((spec) => spec.targetKey === targetKey)?.label ?? targetKey
}

function aggregateDomains(targets: TargetMetrics[]): Array<{ domain: string; count: number; surfaces: string[] }> {
  const totals = new Map<string, { count: number; surfaces: string[] }>()
  for (const target of targets) {
    const label = targetLabel(target.targetKey)
    for (const { domain, count } of target.topDomains) {
      const entry = totals.get(domain) ?? { count: 0, surfaces: [] }
      entry.count += count
      entry.surfaces.push(label)
      totals.set(domain, entry)
    }
  }
  return [...totals].map(([domain, entry]) => ({ domain, ...entry })).sort((a, b) => b.count - a.count || a.domain.localeCompare(b.domain))
}

function projectCitations(payload: ReportSnapshotPayload): CitationSummary[] {
  const runDate = payload.generatedAt.slice(0, 10)
  return aggregateDomains(publishedTargets(payload)).map(({ domain, count, surfaces }) => ({
    id: domain,
    title: domain,
    domain,
    url: `https://${domain}`,
    count,
    change: null,
    category: "top",
    summary: `Cited in ${count} API-backed answers.`,
    evidenceCount: count,
    surfaces,
    runDate,
  }))
}

function projectSources(citations: CitationSummary[]): SourceSummary[] {
  if (citations.length === 0) return []
  const count = citations.reduce((sum, citation) => sum + citation.count, 0)
  return [{ label: "Cited domains", count, share: 100, domains: citations.slice(0, 3).map((citation) => citation.domain) }]
}

function describeScope(payload: ReportSnapshotPayload): { takeaway: string; explanation: string } {
  const score = headlineScore(payload)
  const included = payload.overall.includedTargets
  const omitted = payload.targets.filter((target) => target.status !== "published")
  const partial = payload.runStatus === "partial"
  const cities = payload.cities?.map((city) => cityName(city.city)) ?? []
  const where = cities.length > 0 ? ` across ${cities.join(", ")} (each city weighted equally)` : ""
  const headline =
    score === null
      ? "API-backed estimate: no target published enough answers to compute a score."
      : `API-backed estimate: ${payload.brand} is named in ${score}% of discovery answers${where}.`
  const measured = included.length > 0 ? `Based on ${included.map(targetLabel).join(", ")}.` : "No target published results."
  const omittedNote =
    omitted.length > 0
      ? ` Not scored: ${omitted.map((target) => `${targetLabel(target.targetKey)} (${target.status})`).join(", ")}.`
      : ""
  const partialNote = partial ? " This report is partial." : ""
  const recommended = payload.overall.brandRecommended
  const recommendedNote = recommended && recommended.value !== null
    ? ` It is recommended, not only named, in ${Math.round(recommended.value * 100)}% of ${recommended.denominator} labelled answers (automated labels, not yet checked against hand labels).`
    : ""
  return {
    takeaway: `${partial ? "Partial report. " : ""}${headline}`,
    explanation: `${measured}${recommendedNote}${omittedNote}${partialNote} Estimates come from provider APIs, not consumer-app observations.`,
  }
}

export function projectSnapshot(
  payload: ReportSnapshotPayload,
  filters: ReportFilters,
  competitorNames: CompetitorNames = {},
): VisibilityReport {
  const published = publishedTargets(payload)
  const share = pool(published.map((target) => target.shareOfVoice))
  const citations = projectCitations(payload)
  const { scope, notes } = snapshotScope(payload, filters)
  const description = describeScope(payload)
  return {
    id: payload.runId,
    brandName: payload.brand,
    kind: "rapid",
    generatedAt: payload.generatedAt,
    questionCount: payload.questionCount,
    scope,
    score: headlineScore(payload),
    scoreChange: null,
    takeaway: description.takeaway,
    explanation: [description.explanation, ...notes].join(" "),
    scopeLocked: true,
    metrics: {
      mentions: payload.overall.brandInclusion.value === null ? null : payload.overall.brandInclusion.numerator,
      mentionChange: null,
      averagePosition: null,
      positionChange: null,
      shareOfVoice: share.value === null ? null : Number((share.value * 100).toFixed(1)),
      shareOfVoiceChange: null,
    },
    trend: [],
    surfaces: projectSurfaces(payload, filters.surfaces),
    competitors: projectCompetitors(payload, competitorNames),
    outcomes: [],
    citations,
    sources: projectSources(citations),
    cities: projectCities(payload.cities, competitorNames),
    intents: projectIntents(payload.intents),
    positioning: projectPositioning(payload.positioning),
  }
}
