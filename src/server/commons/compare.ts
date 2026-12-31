import { enoughToCompare, formatSharePercent, guessBand, isMajorityPick, isMinorityPick, roundedShare, sampleBand } from "./thresholds"
import { OTHER_NAMES, type Assistant, type EvidenceType, type PublicAnswer, type QuestionKind, type SampleBand } from "./types"

export type TopPickCount = { name: string; count: number }

export type AssistantSplit = {
  assistant: Assistant
  answerCount: number
  band: SampleBand
  leadingTopPick: string | null
  tiedNames?: string[]
  specialLead?: string | null
  topPicks: TopPickCount[]
}

export type GroupSummary = {
  evidenceType: EvidenceType
  questionId: string
  questionKind: QuestionKind
  groupKind: "city" | "country" | "everyone" | "city-progress"
  groupLabel: string
  assistantsCovered: "all" | Assistant
  answerCount: number
  band: SampleBand
  topPicks: TopPickCount[]
  leadingTopPick: string | null
  tiedNames: string[]
  specialLead: string | null
  agreement: number | null
  assistantSplit: AssistantSplit[]
  canSayDiffersByCity: boolean
}

export type ComparisonResult = {
  evidenceType: EvidenceType
  questionKind: QuestionKind
  yourTopPick: string | null
  yourPublicPick: string | null
  recommendedNone: boolean
  yourAssistant: Assistant
  sameTopPickCount: number
  matchKind: "minority" | "majority" | "middle" | "none"
  group: GroupSummary
  sentence: string
  headline: string
  fallbackNote: string
}

function accepted(rows: readonly PublicAnswer[], evidenceType: EvidenceType, questionId: string): PublicAnswer[] {
  return rows.filter((row) =>
    row.evidenceType === evidenceType
    && row.questionId === questionId
    && row.moderationStatus === "accepted",
  )
}

/** Public top pick. Unlisted names collapse to Other names and never identify the private label. */
export function publicTopPickOf(row: PublicAnswer): string | null {
  const pick = row.labels?.brands.find((brand) => brand.topPick && brand.recommended === "yes")
  if (!pick) return null
  return pick.known ? pick.name : OTHER_NAMES
}

export function privateTopPickOf(row: PublicAnswer): string | null {
  return row.labels?.brands.find((brand) => brand.topPick && brand.recommended === "yes")?.name ?? null
}

export const NO_TOP_PICK = "No top pick"
export const NO_RECOMMENDATION = "Didn't recommend any"
export const EVERYTHING_ELSE = "Everything else"

export function publicOutcomeOf(row: PublicAnswer): string {
  if (recommendedNoneOf(row)) return NO_RECOMMENDATION
  return publicTopPickOf(row) ?? NO_TOP_PICK
}

function countTopPicks(rows: readonly PublicAnswer[]): TopPickCount[] {
  const counts = new Map<string, number>()
  for (const row of rows) {
    const name = publicOutcomeOf(row)
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

const SPECIAL_OUTCOMES = new Set([OTHER_NAMES, NO_TOP_PICK, NO_RECOMMENDATION])

function reviewedPicks(picks: TopPickCount[]): TopPickCount[] {
  return picks.filter((pick) => !SPECIAL_OUTCOMES.has(pick.name))
}

function tiedReviewed(picks: TopPickCount[]): string[] {
  const reviewed = reviewedPicks(picks)
  const top = reviewed[0]?.count ?? 0
  if (top <= 0) return []
  const names = reviewed.filter((pick) => pick.count === top).map((pick) => pick.name)
  return names.length > 1 ? names : []
}

function specialLeadOf(picks: TopPickCount[]): string | null {
  const highest = picks[0]?.count ?? 0
  if (highest <= 0) return null
  const leaders = picks.filter((pick) => pick.count === highest)
  const special = leaders.find((pick) => SPECIAL_OUTCOMES.has(pick.name))
  return special?.name ?? null
}

function leadingReviewed(picks: TopPickCount[]): string | null {
  if (tiedReviewed(picks).length > 0 || specialLeadOf(picks)) return null
  return reviewedPicks(picks)[0]?.name ?? null
}

function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ""
  if (names.length === 2) return `${names[0]} and ${names[1]}`
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`
}

function assistantSplit(rows: readonly PublicAnswer[]): AssistantSplit[] {
  return (["chatgpt", "claude", "gemini"] as const).map((assistant) => {
    const subset = rows.filter((row) => row.assistant === assistant)
    const band = sampleBand(subset.length)
    const topPicks = band === "hidden" ? [] : countTopPicks(subset)
    return {
      assistant,
      answerCount: subset.length,
      band,
      leadingTopPick: band === "hidden" ? null : leadingReviewed(topPicks),
      tiedNames: band === "hidden" ? [] : tiedReviewed(topPicks),
      specialLead: band === "hidden" ? null : specialLeadOf(topPicks),
      topPicks,
    }
  })
}

function summarizeGroup(
  rows: readonly PublicAnswer[],
  evidenceType: EvidenceType,
  questionId: string,
  questionKind: QuestionKind,
  groupKind: GroupSummary["groupKind"],
  groupLabel: string,
): GroupSummary {
  const band = sampleBand(rows.length)
  const topPicks = band === "hidden" ? [] : countTopPicks(rows)
  const leadingTopPick = band === "hidden" ? null : leadingReviewed(topPicks)
  const tiedNames = band === "hidden" ? [] : tiedReviewed(topPicks)
  const specialLead = band === "hidden" ? null : specialLeadOf(topPicks)
  const leadingCount = topPicks.find((pick) => pick.name === leadingTopPick)?.count ?? 0
  return {
    evidenceType,
    questionId,
    questionKind,
    groupKind,
    groupLabel,
    assistantsCovered: "all",
    answerCount: rows.length,
    band,
    topPicks,
    leadingTopPick,
    tiedNames,
    specialLead,
    agreement: band === "percent" && rows.length > 0 && leadingTopPick ? leadingCount / rows.length : null,
    assistantSplit: assistantSplit(rows),
    canSayDiffersByCity: questionKind === "same-wording",
  }
}

/** City-only summary. The map never falls back to a country or to all cities. */
export function summarizeCity(
  rows: readonly PublicAnswer[],
  input: {
    evidenceType: EvidenceType
    questionId: string
    questionKind: QuestionKind
    cityId: string
    cityName: string
  },
): GroupSummary {
  const cityRows = accepted(rows, input.evidenceType, input.questionId)
    .filter((row) => row.cityId === input.cityId)
  if (!enoughToCompare(cityRows.length)) {
    return summarizeGroup(cityRows, input.evidenceType, input.questionId, input.questionKind, "city-progress", input.cityName)
  }
  return summarizeGroup(cityRows, input.evidenceType, input.questionId, input.questionKind, "city", input.cityName)
}

export function summarizeResults(
  rows: readonly PublicAnswer[],
  input: {
    evidenceType: EvidenceType
    questionId: string
    questionKind: QuestionKind
    cityId: string
    cityName: string
    countryCode: string
    countryName: string
    excludeId?: string
  },
): GroupSummary {
  const pool = accepted(rows, input.evidenceType, input.questionId)
    .filter((row) => row.id !== input.excludeId)

  if (input.questionKind === "city-named") {
    const cityRows = pool.filter((row) => row.cityId === input.cityId)
    if (!enoughToCompare(cityRows.length)) {
      return summarizeGroup(cityRows, input.evidenceType, input.questionId, input.questionKind, "city-progress", input.cityName)
    }
    return summarizeGroup(cityRows, input.evidenceType, input.questionId, input.questionKind, "city", input.cityName)
  }

  const cityRows = pool.filter((row) => row.cityId === input.cityId)
  if (enoughToCompare(cityRows.length)) {
    return summarizeGroup(cityRows, input.evidenceType, input.questionId, input.questionKind, "city", input.cityName)
  }
  const countryRows = pool.filter((row) => row.countryCode === input.countryCode)
  if (enoughToCompare(countryRows.length)) {
    return summarizeGroup(countryRows, input.evidenceType, input.questionId, input.questionKind, "country", input.countryName)
  }
  if (enoughToCompare(pool.length)) {
    return summarizeGroup(pool, input.evidenceType, input.questionId, input.questionKind, "everyone", "all cities")
  }
  return summarizeGroup(cityRows, input.evidenceType, input.questionId, input.questionKind, "city-progress", input.cityName)
}

function samePickCount(row: PublicAnswer, others: readonly PublicAnswer[]): number {
  const mine = publicOutcomeOf(row)
  if (mine === OTHER_NAMES) return 0
  return others.filter((other) => publicOutcomeOf(other) === mine).length
}

export function recommendedNoneOf(row: PublicAnswer): boolean {
  return !(row.labels?.brands ?? []).some((brand) => brand.recommended === "yes")
}

export function revealHeadline(input: {
  yourPublicPick: string | null
  sameTopPickCount: number
  otherCount: number
  band: SampleBand
  recommendedNone?: boolean
}): string {
  if (!input.yourPublicPick) {
    if (input.band === "hidden") return `${input.otherCount} others so far. 10 are needed before a split is shown.`
    const outcome = input.recommendedNone ? "no recommendation" : "no clear top pick"
    if (input.band === "counts") return `${input.sameTopPickCount} of ${input.otherCount} others got ${outcome} either.`
    const pct = formatSharePercent(input.sameTopPickCount, input.otherCount)
    return `${pct} of ${input.otherCount} others got ${outcome} either.`
  }
  if (input.yourPublicPick === OTHER_NAMES) {
    return input.otherCount < 10
      ? "Not enough other answers yet to compare top picks."
      : "Your top pick is not a reviewed name, so it is not compared with the others yet."
  }
  if (input.band === "hidden") {
    return `${input.otherCount} others so far. 10 are needed before a split is shown.`
  }
  if (input.sameTopPickCount === 0) {
    return `None of ${input.otherCount} others got the same top pick.`
  }
  if (input.band === "counts") {
    return `${input.sameTopPickCount} of ${input.otherCount} others picked ${input.yourPublicPick} as the top pick.`
  }
  const pct = formatSharePercent(input.sameTopPickCount, input.otherCount)
  const shown = pct === "Less than 1%" ? "less than 1%" : pct === "More than 99%" ? "more than 99%" : pct
  const band = guessBand(roundedShare(input.sameTopPickCount, input.otherCount))
  if (band === "few") return `Only ${shown} of ${input.otherCount} others got the same top pick.`
  if (band === "most") return `Most of ${input.otherCount} others got the same top pick (${pct}).`
  return `About half of ${input.otherCount} others got the same top pick (${pct}).`
}

export function assistantSplitLine(item: AssistantSplit): string {
  const name = item.assistant === "chatgpt" ? "ChatGPT" : item.assistant === "claude" ? "Claude" : "Gemini"
  if (item.band === "hidden") return `${name}: ${item.answerCount} others · not enough yet`
  if ((item.tiedNames ?? []).length > 1) return `${name}: ${joinNames(item.tiedNames ?? [])} tied`
  if (item.specialLead) {
    const reviewed = item.topPicks.find((pick) => pick.name !== OTHER_NAMES && pick.name !== NO_TOP_PICK && pick.name !== NO_RECOMMENDATION)
    const reviewedBit = reviewed ? `; ${reviewed.name} was the most picked reviewed brand` : ""
    return `${name}: ${item.specialLead} was the most common result${reviewedBit}`
  }
  const leading = item.topPicks.find((pick) => pick.name === item.leadingTopPick)
  if (!leading || !item.leadingTopPick) return `${name}: ${item.answerCount} others · no reviewed top pick yet`
  if (item.band === "counts") {
    return `${name}: ${leading.count} of ${item.answerCount} picked ${item.leadingTopPick}`
  }
  const pct = formatSharePercent(leading.count, item.answerCount)
  return `${name}: ${pct} of ${item.answerCount} picked ${item.leadingTopPick}`
}

export function compareAnswer(row: PublicAnswer, allRows: readonly PublicAnswer[]): ComparisonResult {
  const group = summarizeResults(allRows, {
    evidenceType: row.evidenceType,
    questionId: row.questionId,
    questionKind: row.questionKind,
    cityId: row.cityId,
    cityName: row.cityName,
    countryCode: row.countryCode,
    countryName: row.countryName,
    excludeId: row.id,
  })
  const others = allRows.filter((item) =>
    item.id !== row.id
    && item.evidenceType === row.evidenceType
    && item.questionId === row.questionId
    && item.moderationStatus === "accepted"
    && (group.groupKind === "city" || group.groupKind === "city-progress" ? item.cityId === row.cityId
      : group.groupKind === "country" ? item.countryCode === row.countryCode
      : true),
  )
  const yourPublicPick = publicTopPickOf(row)
  const recommendedNone = recommendedNoneOf(row)
  const sameTopPickCount = samePickCount(row, others)
  const matchKind = yourPublicPick === OTHER_NAMES || group.band === "hidden"
    ? "none"
    : group.band === "counts" ? "middle"
    : isMinorityPick(sameTopPickCount, group.answerCount) ? "minority"
    : isMajorityPick(sameTopPickCount, group.answerCount) ? "majority"
    : "middle"
  const headline = revealHeadline({
    yourPublicPick,
    sameTopPickCount,
    otherCount: group.answerCount,
    band: group.band,
    recommendedNone,
  })
  const assistantName = row.assistant === "chatgpt" ? "ChatGPT" : row.assistant === "claude" ? "Claude" : "Gemini"
  const yours = yourPublicPick ?? "no top pick"
  const sentence = `${assistantName} told me ${yours === OTHER_NAMES ? "another name" : yours}. ${headline}`
  let fallbackNote = `Compared with ${group.answerCount} others from all three assistants, shared from ${group.groupLabel}.`
  if (group.tiedNames.length > 1) fallbackNote = `${joinNames(group.tiedNames)} tied. ${fallbackNote}`
  else if (group.specialLead) fallbackNote = `${group.specialLead} was the most common result. ${fallbackNote}`
  if (row.questionKind === "city-named") {
    fallbackNote = group.band === "hidden"
      ? `${row.cityName} does not have enough others yet. City-named questions stay inside that city. The group covers ChatGPT, Claude and Gemini.`
      : `Compared only with others from ${row.cityName}, because the question names the city. The group covers ChatGPT, Claude and Gemini.`
  } else if (group.groupKind === "country") {
    fallbackNote = `${row.cityName} has fewer than 10 others, so this compares with ${group.answerCount} others shared from ${row.countryName}, across ChatGPT, Claude and Gemini.`
  } else if (group.groupKind === "everyone") {
    fallbackNote = `${row.cityName} and ${row.countryName} have fewer than 10 others, so this compares with ${group.answerCount} others from all cities, across ChatGPT, Claude and Gemini.`
  }
  return {
    evidenceType: row.evidenceType,
    questionKind: row.questionKind,
    yourTopPick: yourPublicPick,
    yourPublicPick,
    recommendedNone,
    yourAssistant: row.assistant,
    sameTopPickCount,
    matchKind,
    group,
    sentence,
    headline,
    fallbackNote,
  }
}

export function cityNamedComparisonStaysInCity(group: GroupSummary): boolean {
  return group.questionKind !== "city-named" || group.groupKind === "city" || group.groupKind === "city-progress"
}

export function agreementShare(rows: readonly PublicAnswer[]): { leadingTopPick: string | null; agreement: number | null } {
  if (rows.length === 0) return { leadingTopPick: null, agreement: null }
  const picks = countTopPicks(rows)
  const leading = leadingReviewed(picks)
  if (!leading) return { leadingTopPick: null, agreement: 0 }
  const count = picks.find((pick) => pick.name === leading)?.count ?? 0
  return { leadingTopPick: leading, agreement: sampleBand(rows.length) === "percent" ? count / rows.length : null }
}
