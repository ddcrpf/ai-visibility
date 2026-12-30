import type { IndexEstimate } from "@/server/measurement/analysis/need-index"
import type { Metric, ReportSnapshotPayload, TargetMetrics } from "@/server/measurement/analysis/scoring"

import { cityMean } from "@/server/measurement/analysis/city-scoring"
import { wilsonRange } from "@/server/measurement/analysis/scoring-metrics"

import { projectCities } from "./city-projection"
import {
  JUDGE_OFF_HELP,
  NO_CLEAR_ANSWERS,
  OLD_SNAPSHOT_NO_INDEX,
  SCORE_UNAVAILABLE,
  SMALL_COUNT,
} from "./headline-copy"
import { projectIntents } from "./intent-projection"
import { projectPositioning } from "./positioning-projection"
import { isFakeTarget, targetLabel } from "./target-labels"
import type {
  AssistantHeadline,
  CitationSummary,
  CompetitorSummary,
  NamedSummary,
  RecommendedSummary,
  ReportFilters,
  SourceSummary,
  SurfaceSummary,
  VisibilityReport,
} from "./types"

export type CompetitorNames = Record<string, string>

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

function indexPercent(value: number | null | undefined): number | null {
  return value === null || value === undefined ? null : Math.round(value * 100)
}

function indexRangePercent(range: IndexEstimate["range"]): { low: number; high: number } | null {
  if (!range) return null
  return { low: Math.round(range.low * 1000) / 10, high: Math.round(range.high * 1000) / 10 }
}

function needSum(index: IndexEstimate): number {
  return index.byNeed.reduce((sum, need) => sum + need.sum, 0)
}

function namedFromIndex(index: IndexEstimate | undefined, fallback: Metric): NamedSummary {
  if (index) {
    return {
      score: indexPercent(index.value),
      range: indexRangePercent(index.range),
      answers: index.decided,
      numerator: needSum(index),
      denominator: index.decided,
      index: index.value,
    }
  }
  return {
    score: percent(fallback),
    range: wilsonRange(fallback),
    answers: fallback.denominator,
    numerator: fallback.numerator,
    denominator: fallback.denominator,
  }
}

function recommendedNeedMissing(target: TargetMetrics, evidence: ReportSnapshotPayload["evidence"]): boolean {
  const named = target.brandIndex?.named
  const recommended = target.brandIndex?.recommended
  if (!named || !recommended) return false
  if (recommended.missing.length > 0) return true
  const decidedNeeds = new Set(recommended.byNeed.filter((need) => need.decided > 0).map((need) => need.need))
  if (named.byNeed.some((need) => !decidedNeeds.has(need.need))) return true
  const cells = new Map<string, { answers: number; labelled: number; questionId: string }>()
  const labelledQuestions = new Set<string>()
  for (const entry of evidence) {
    if (entry.targetKey !== target.targetKey) continue
    const key = `${entry.city ?? "all"}/${entry.questionId}`
    const cell = cells.get(key) ?? { answers: 0, labelled: 0, questionId: entry.questionId }
    cell.answers += 1
    if (entry.recommended !== undefined) {
      cell.labelled += 1
      labelledQuestions.add(entry.questionId)
    }
    cells.set(key, cell)
  }
  return [...cells.values()].some((cell) => cell.answers > 0 && cell.labelled === 0 && labelledQuestions.has(cell.questionId))
}

function recommendedFromTarget(target: TargetMetrics, evidence: ReportSnapshotPayload["evidence"] = []): RecommendedSummary | null {
  const index = target.brandIndex?.recommended
  if (!index) return null
  const unavailable = index.value === null || recommendedNeedMissing(target, evidence)
  return {
    score: unavailable ? null : indexPercent(index.value),
    range: unavailable ? null : indexRangePercent(index.range),
    answers: index.decided,
    numerator: needSum(index),
    denominator: index.decided,
    index: index.value,
    decided: index.decided,
    undecided: index.undecided,
    labelled: index.decided + index.undecided,
    totalAnswers: target.brandInclusion.denominator,
  }
}

function unpublishedExplanation(target: TargetMetrics): string {
  if (target.status === "insufficient-coverage") {
    return `Planned but not published: not enough successful answers (observed ${target.observed} of ${target.planned})`
  }
  if (target.status === "failed") {
    return `Planned but failed: no successful answers (observed ${target.observed} of ${target.planned})`
  }
  return "Planned but unavailable for this run"
}

function assistantFromTarget(target: TargetMetrics, evidence: ReportSnapshotPayload["evidence"]): AssistantHeadline {
  const recommended = target.status === "published" ? recommendedFromTarget(target, evidence) : null
  const named = target.status === "published" ? namedFromIndex(target.brandIndex?.named, target.brandInclusion) : null
  const labelled = recommended?.labelled ?? (target.brandRecommended ? target.brandRecommended.denominator : 0)
  return {
    targetKey: target.targetKey,
    label: targetLabel(target.targetKey),
    fake: isFakeTarget(target.targetKey),
    status: target.status,
    planned: target.planned,
    observed: target.observed,
    failed: target.failed,
    recommended,
    named,
    labelledAnswers: labelled,
    totalAnswers: target.brandInclusion.denominator,
  }
}

function measuredSurface(target: TargetMetrics, evidence: ReportSnapshotPayload["evidence"]): SurfaceSummary {
  const label = targetLabel(target.targetKey)
  const fake = isFakeTarget(target.targetKey)
  const base = { id: target.targetKey, label, scoreChange: null, fake, status: target.status }
  if (target.status !== "published") {
    return {
      ...base,
      score: null,
      mentions: 0,
      availability: "unavailable",
      explanation: unpublishedExplanation(target),
    }
  }
  const recommended = recommendedFromTarget(target, evidence)
  const named = namedFromIndex(target.brandIndex?.named, target.brandInclusion)
  return {
    ...base,
    score: recommended?.score ?? null,
    range: recommended && (recommended.decided ?? recommended.denominator) >= SMALL_COUNT ? recommended.range : null,
    ...(recommended ? { recommended } : {}),
    named,
    mentions: target.brandInclusion.numerator,
    availability: "available",
  }
}

function publishedTargets(payload: ReportSnapshotPayload): TargetMetrics[] {
  return payload.targets.filter((target) => target.status === "published")
}

/** Named coverage used beside rivals: equal-city mean when the snapshot has one, else the pooled fraction. */
function namedHeadline(payload: ReportSnapshotPayload): number | null {
  const { cityMean: mean, brandInclusion } = payload.overall
  const value = mean === undefined ? brandInclusion.value : mean
  return value === null ? null : Math.round(value * 100)
}

function rivalNamedCoverage(payload: ReportSnapshotPayload, id: string, pooled: Metric): number | null {
  if (payload.overall.cityMean === undefined || !payload.cities) return percent(pooled)
  const mean = cityMean(payload.cities.map((city) => city.competitorInclusion[id]?.value ?? null))
  return mean === null ? null : Math.round(mean * 100)
}

function projectCompetitors(payload: ReportSnapshotPayload, names: CompetitorNames): CompetitorSummary[] {
  const published = publishedTargets(payload)
  const brandInclusion = payload.overall.brandInclusion
  const brandShare = pool(published.map((target) => target.shareOfVoice))
  const brand = {
    brand: payload.brand,
    coverage: namedHeadline(payload),
    mentions: brandInclusion.value === null ? null : brandInclusion.numerator,
    shareOfVoice: brandShare.value === null ? null : Number((brandShare.value * 100).toFixed(1)),
    isCurrentBrand: true,
  }
  const ids = [...new Set(published.flatMap((target) => Object.keys(target.competitorInclusion)))]
  const rivals = ids.map((id) => {
    const pooled = pool(published.map((target) => target.competitorInclusion[id]).filter(Boolean))
    return {
      brand: names[id] ?? id,
      coverage: rivalNamedCoverage(payload, id, pooled),
      mentions: pooled.value === null ? null : pooled.numerator,
      shareOfVoice: null,
      isCurrentBrand: false,
    }
  })
  return [brand, ...rivals]
    .sort((a, b) => (b.coverage ?? -1) - (a.coverage ?? -1) || Number(b.isCurrentBrand) - Number(a.isCurrentBrand))
    .map((entry, index) => ({ ...entry, rank: index + 1, positiveFraming: null, sentiment: null }))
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

function recommendedHeadlineScore(assistants: AssistantHeadline[]): number | null {
  const published = assistants.filter((assistant) => assistant.status === "published")
  if (published.length !== 1) return null
  const recommended = published[0].recommended
  if (!recommended || recommended.score === null) return null
  if (recommended.denominator < SMALL_COUNT) return null
  return recommended.score
}

function describeAssistantRecommended(assistant: AssistantHeadline): string {
  const recommended = assistant.recommended
  if (!recommended) return `${assistant.label}: Recommended: not measured yet`
  if (recommended.denominator === 0) return `${assistant.label}: ${NO_CLEAR_ANSWERS}`
  const count = `Recommended in ${recommended.numerator} of ${recommended.denominator} answers`
  if (recommended.score === null) return `${assistant.label}: ${SCORE_UNAVAILABLE}. ${count}`
  if (recommended.denominator < SMALL_COUNT) return `${assistant.label}: recommended count is shown beside this summary.`
  return `${assistant.label}: recommended score, range and count are shown beside this summary.`
}

function describeScope(payload: ReportSnapshotPayload, assistants: AssistantHeadline[]): { takeaway: string; explanation: string; judgeHelp?: string } {
  const included = payload.overall.includedTargets
  const omitted = payload.targets.filter((target) => target.status !== "published")
  const partial = payload.runStatus === "partial"
  const published = assistants.filter((assistant) => assistant.status === "published")
  const anyIndex = published.some((assistant) => assistant.recommended)
  const anyBrandIndex = payload.targets.some((target) => target.brandIndex)
  const namedNumerator = published.reduce((sum, assistant) => sum + (assistant.named?.numerator ?? 0), 0)
  const namedDenominator = published.reduce((sum, assistant) => sum + (assistant.named?.denominator ?? 0), 0)
  const namedNote = namedDenominator === 0
    ? "Named: not scored."
    : `Named in ${namedNumerator} of ${namedDenominator} answers.`

  let headline: string
  let judgeHelp: string | undefined
  if (!anyBrandIndex) {
    headline = OLD_SNAPSHOT_NO_INDEX
    judgeHelp = JUDGE_OFF_HELP
  } else if (!anyIndex) {
    headline = "Recommended: not measured yet."
    judgeHelp = JUDGE_OFF_HELP
  } else if (published.length === 1) {
    headline = describeAssistantRecommended(published[0])
  } else {
    headline = `Recommended is scored per assistant, not blended. ${published.map(describeAssistantRecommended).join(" ")}`
  }

  const measured = included.length > 0
    ? `Measured: ${included.map(targetLabel).join(", ")}.`
    : "No target published results."
  const omittedNote =
    omitted.length > 0
      ? ` Not scored: ${omitted.map((target) => `${targetLabel(target.targetKey)} (${target.status === "failed" ? "planned but failed" : target.status})`).join(", ")}.`
      : ""
  const partialNote = partial ? " This report is partial." : ""
  return {
    takeaway: `${partial ? "Partial report. " : ""}${headline}`,
    explanation: `${measured} ${namedNote}${omittedNote}${partialNote} Estimates come from provider APIs, not consumer-app observations.`,
    ...(judgeHelp ? { judgeHelp } : {}),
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
  const assistants = payload.targets.map((target) => assistantFromTarget(target, payload.evidence))
  const description = describeScope(payload, assistants)
  const labelled = assistants.reduce((sum, assistant) => sum + assistant.labelledAnswers, 0)
  const total = assistants.reduce((sum, assistant) => sum + assistant.totalAnswers, 0)
  const recommendedMeasured = assistants.some((assistant) => assistant.recommended)
  return {
    id: payload.runId,
    brandName: payload.brand,
    kind: "rapid",
    generatedAt: payload.generatedAt,
    questionCount: payload.questionCount,
    scope,
    score: recommendedHeadlineScore(assistants),
    scoreChange: null,
    takeaway: description.takeaway,
    explanation: [description.explanation, ...notes].join(" "),
    scopeLocked: true,
    recommendedMeasured,
    namedScore: namedHeadline(payload),
    namedCount: payload.overall.brandInclusion.denominator > 0
      ? { numerator: payload.overall.brandInclusion.numerator, denominator: payload.overall.brandInclusion.denominator }
      : null,
    assistants,
    labelledAnswers: total > 0 ? { labelled, total } : null,
    rivalMeasure: "named",
    rivalMeasureLabel: "Named",
    ...(description.judgeHelp ? { judgeHelp: description.judgeHelp } : {}),
    metrics: {
      mentions: payload.overall.brandInclusion.value === null ? null : payload.overall.brandInclusion.numerator,
      mentionChange: null,
      averagePosition: null,
      positionChange: null,
      shareOfVoice: share.value === null ? null : Number((share.value * 100).toFixed(1)),
      shareOfVoiceChange: null,
    },
    trend: [],
    surfaces: payload.targets.map((target) => measuredSurface(target, payload.evidence)),
    competitors: projectCompetitors(payload, competitorNames),
    outcomes: [],
    citations,
    sources: projectSources(citations),
    cities: projectCities(payload.cities, competitorNames),
    intents: projectIntents(payload.intents),
    positioning: projectPositioning(payload.positioning),
  }
}
