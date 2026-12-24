import { enoughToCompare, formatShare, sampleBand } from "./thresholds"
import type { Assistant, EvidenceType, QuestionKind, SampleBand, StoredAnswer } from "./types"

export type TopPickCount = { name: string; count: number }

export type GroupSummary = {
  evidenceType: EvidenceType
  questionId: string
  questionKind: QuestionKind
  groupKind: "city" | "country" | "everyone" | "city-progress"
  groupLabel: string
  answerCount: number
  band: SampleBand
  topPicks: TopPickCount[]
  leadingTopPick: string | null
  agreement: number | null
  assistantAgreement: { assistant: Assistant; leadingTopPick: string | null; answerCount: number }[]
  canSayDiffersByCity: boolean
}

export type ComparisonResult = {
  evidenceType: EvidenceType
  questionKind: QuestionKind
  yourTopPick: string | null
  yourAssistant: Assistant
  group: GroupSummary
  sentence: string
  fallbackNote: string
}

function accepted(rows: readonly StoredAnswer[], evidenceType: EvidenceType, questionId: string): StoredAnswer[] {
  return rows.filter((row) =>
    row.evidenceType === evidenceType
    && row.questionId === questionId
    && row.moderationStatus === "accepted"
    && !row.unknownBrandsPending,
  )
}

export function topPickOf(row: StoredAnswer): string | null {
  const pick = row.labels?.brands.find((brand) => brand.topPick && brand.recommended === "yes" && brand.known)
  return pick?.name ?? null
}

function countTopPicks(rows: readonly StoredAnswer[]): TopPickCount[] {
  const counts = new Map<string, number>()
  for (const row of rows) {
    const name = topPickOf(row)
    if (!name) continue
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

/**
 * Agreement: the share of answers in the group whose top pick is the group's most common top pick.
 * Answers with no top pick stay in the denominator. Documented in docs/commons.md.
 */
export function agreementShare(rows: readonly StoredAnswer[]): { leadingTopPick: string | null; agreement: number | null } {
  if (rows.length === 0) return { leadingTopPick: null, agreement: null }
  const picks = countTopPicks(rows)
  const leading = picks[0]
  if (!leading) return { leadingTopPick: null, agreement: 0 }
  return { leadingTopPick: leading.name, agreement: leading.count / rows.length }
}

function assistantAgreement(rows: readonly StoredAnswer[]): GroupSummary["assistantAgreement"] {
  const assistants: Assistant[] = ["chatgpt", "claude", "gemini"]
  return assistants.map((assistant) => {
    const subset = rows.filter((row) => row.assistant === assistant)
    return { assistant, leadingTopPick: agreementShare(subset).leadingTopPick, answerCount: subset.length }
  })
}

function summarizeGroup(
  rows: readonly StoredAnswer[],
  evidenceType: EvidenceType,
  questionId: string,
  questionKind: QuestionKind,
  groupKind: GroupSummary["groupKind"],
  groupLabel: string,
): GroupSummary {
  const band = sampleBand(rows.length)
  const { leadingTopPick, agreement } = agreementShare(rows)
  return {
    evidenceType,
    questionId,
    questionKind,
    groupKind,
    groupLabel,
    answerCount: rows.length,
    band,
    topPicks: band === "hidden" ? [] : countTopPicks(rows),
    leadingTopPick: band === "hidden" ? null : leadingTopPick,
    agreement: band === "hidden" ? null : agreement,
    assistantAgreement: questionKind === "city-named" ? assistantAgreement(rows) : [],
    canSayDiffersByCity: questionKind === "same-wording",
  }
}

/**
 * Shared server-side summary used by comparison, cards, and later the map and leaderboard.
 * Example, volunteer and API rows are never mixed. Held and pending-brand rows are left out.
 */
export function summarizeResults(
  rows: readonly StoredAnswer[],
  input: {
    evidenceType: EvidenceType
    questionId: string
    questionKind: QuestionKind
    cityId: string
    cityName: string
    countryCode: string
    countryName: string
    assistant?: Assistant | null
  },
): GroupSummary {
  const pool = accepted(rows, input.evidenceType, input.questionId)
    .filter((row) => !input.assistant || row.assistant === input.assistant)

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
  const everyone = pool
  if (enoughToCompare(everyone.length)) {
    return summarizeGroup(everyone, input.evidenceType, input.questionId, input.questionKind, "everyone", "all cities")
  }
  return summarizeGroup(cityRows, input.evidenceType, input.questionId, input.questionKind, "city-progress", input.cityName)
}

function groupPhrase(group: GroupSummary): string {
  if (group.groupKind === "city") return `answers shared from ${group.groupLabel}`
  if (group.groupKind === "country") return `answers shared from ${group.groupLabel}`
  if (group.groupKind === "everyone") return "answers shared from all cities"
  return `answers shared from ${group.groupLabel}`
}

export function comparisonSentence(yourAssistant: Assistant, yourTopPick: string | null, group: GroupSummary): string {
  const assistantName = yourAssistant === "chatgpt" ? "ChatGPT" : yourAssistant === "claude" ? "Claude" : "Gemini"
  const yours = yourTopPick ?? "no clear top pick"
  if (group.questionKind === "city-named") {
    if (group.band === "hidden") {
      return `${assistantName} told me ${yours}. ${group.groupLabel} has ${group.answerCount} answers so far. 10 are needed before a city result is shown.`
    }
    const leading = group.leadingTopPick ?? "no shared top pick"
    const share = formatShare(
      group.topPicks.find((pick) => pick.name === leading)?.count ?? 0,
      group.answerCount,
      group.band,
    )
    const agree = group.agreement === null ? "" : ` Agreement in ${group.groupLabel}: ${Math.round(group.agreement * 100)}% of answers named that same top pick.`
    return `${assistantName} told me ${yours}. In ${group.groupLabel}, ${share} ${groupPhrase(group)} picked ${leading}.${agree}`
  }
  if (group.band === "hidden") {
    return `${assistantName} told me ${yours}. Not enough answers yet in ${group.groupLabel} (${group.answerCount}).`
  }
  const leading = group.leadingTopPick ?? "no shared top pick"
  const count = group.topPicks.find((pick) => pick.name === leading)?.count ?? 0
  const share = formatShare(count, group.answerCount, group.band)
  return `${assistantName} told me ${yours}. ${share} ${groupPhrase(group)} picked ${leading}.`
}

export function compareAnswer(row: StoredAnswer, allRows: readonly StoredAnswer[]): ComparisonResult {
  const group = summarizeResults(allRows, {
    evidenceType: row.evidenceType,
    questionId: row.questionId,
    questionKind: row.questionKind,
    cityId: row.cityId,
    cityName: row.cityName,
    countryCode: row.countryCode,
    countryName: row.countryName,
  })
  const yourTopPick = topPickOf(row)
  let fallbackNote = `Compared with ${group.answerCount} ${groupPhrase(group)}.`
  if (row.questionKind === "city-named") {
    fallbackNote = group.band === "hidden"
      ? `${row.cityName} does not have enough answers yet. City-named questions are not compared with a country or worldwide pick.`
      : `Compared only with answers from ${row.cityName}, because the question names the city.`
  } else if (group.groupKind === "country") {
    fallbackNote = `${row.cityName} has fewer than 10 answers, so this compares with ${group.answerCount} answers shared from ${row.countryName}.`
  } else if (group.groupKind === "everyone") {
    fallbackNote = `${row.cityName} and ${row.countryName} have fewer than 10 answers, so this compares with ${group.answerCount} answers shared from all cities.`
  } else if (group.band === "hidden") {
    fallbackNote = `Not enough answers yet. ${group.answerCount} accepted answers are in the smallest group that can be shown.`
  }
  return {
    evidenceType: row.evidenceType,
    questionKind: row.questionKind,
    yourTopPick,
    yourAssistant: row.assistant,
    group,
    sentence: comparisonSentence(row.assistant, yourTopPick, group),
    fallbackNote,
  }
}

/** Guard used by tests: a city-named summary must never fall back past the city. */
export function cityNamedComparisonStaysInCity(group: GroupSummary): boolean {
  return group.questionKind !== "city-named" || group.groupKind === "city" || group.groupKind === "city-progress"
}
