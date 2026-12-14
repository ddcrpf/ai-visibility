import type { PositioningEntry } from "@/server/measurement/analysis/scoring"

import { cityName } from "./city-projection"
import type { PositioningAnswer, PositioningSummary, SupportingPage } from "./types"

const SURFACE_NAMES: Record<string, string> = { "openai-web-search": "ChatGPT", "anthropic-web-search": "Claude" }
const MAX_ASPECTS = 3

function sourcePage(url: string): SupportingPage[] {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return []
    const domain = parsed.hostname.replace(/^www\./u, "")
    return [{ title: domain, domain, url: parsed.toString() }]
  } catch {
    return []
  }
}

function verdictOf(entry: PositioningEntry): PositioningAnswer["verdict"] {
  if (!entry.verdict) return null
  const { lean, phrase } = entry.verdict
  if (!lean) return { leaning: "none", name: null, phrase: null }
  return { leaning: lean.isBrand ? "you" : "competitor", name: lean.name, phrase }
}

function answerOf(entry: PositioningEntry): PositioningAnswer {
  return {
    id: entry.taskId,
    question: entry.question,
    surface: SURFACE_NAMES[entry.targetKey] ?? entry.targetKey,
    verdict: verdictOf(entry),
    quotes: entry.quotes.map((quote) => ({ text: quote.text, sources: quote.links.flatMap(sourcePage) })),
  }
}

/** Answers with a verdict first, then those with quotes, keeping report order otherwise. */
function rank(answer: PositioningAnswer): number {
  if (answer.verdict && answer.verdict.leaning !== "none") return 0
  return answer.quotes.length > 0 ? 1 : 2
}

function groupsOf(entries: readonly PositioningEntry[]): PositioningSummary["groups"] {
  const byCity = new Map<string, PositioningEntry[]>()
  for (const entry of entries) byCity.set(entry.city ?? "", [...(byCity.get(entry.city ?? "") ?? []), entry])
  return [...byCity].map(([city, own]) => ({
    id: city || "all",
    name: city ? cityName(city) : null,
    answers: own.map(answerOf).sort((a, b) => rank(a) - rank(b)),
  }))
}

function countPhrases(claims: ReadonlyArray<{ key: string; phrase: string }>): Array<{ phrase: string; count: number }> {
  const counts = new Map<string, { phrase: string; count: number }>()
  for (const { key, phrase } of claims) {
    const entry = counts.get(key)
    if (entry) entry.count += 1
    else counts.set(key, { phrase, count: 1 })
  }
  return [...counts.values()].sort((a, b) => b.count - a.count).slice(0, MAX_ASPECTS)
}

/** Verdicts, quotes and repeated strength or weakness claims from recognition answers, grouped by city. */
export function projectPositioning(entries: readonly PositioningEntry[] | undefined): PositioningSummary | undefined {
  if (!entries) return undefined
  const verdicts = { you: 0, competitor: 0, none: 0 }
  for (const entry of entries) {
    const verdict = verdictOf(entry)
    if (verdict) verdicts[verdict.leaning] += 1
  }
  const aspects = entries.flatMap((entry) => entry.aspects)
    .map((aspect) => ({ ...aspect, key: `${aspect.entityId}|${aspect.polarity}|${aspect.aspect}` }))
  return {
    verdicts,
    groups: groupsOf(entries),
    inYourFavour: countPhrases(aspects.filter((aspect) => aspect.isBrand && aspect.polarity === "strength")),
    // Against you: your stated weaknesses and the strengths stated for competitors.
    againstYou: countPhrases(aspects.filter((aspect) => (aspect.isBrand ? aspect.polarity === "weakness" : aspect.polarity === "strength"))),
  }
}
