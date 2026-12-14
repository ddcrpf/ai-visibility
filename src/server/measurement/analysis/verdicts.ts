import type { EntitySpec } from "./entities"

/**
 * Explicit verdicts and aspect claims about configured brands, matched with fixed sentence patterns. Precision over
 * recall: a verdict counts only when the sentence states it outright and unconditionally ("Acme Pharmacy is the safer
 * default", "pick PharmEasy"); hedged, conditional ("if you want discounts, pick X") or negated sentences never count.
 */
export type VerdictMatch = { entityId: string; phrase: string }
export type AspectClaim = { entityId: string; polarity: "strength" | "weakness"; aspect: string; phrase: string }

const WORD_CHAR = "[\\p{L}\\p{N}\\p{M}]"
const COMPARATIVE = "(?:safer|better|best|stronger|smarter|more reliable|more trusted|more trustworthy|clear|obvious|top)"
const CHOICE = "(?:default|choice|option|pick|bet|winner|all-rounder|recommendation)"
/** "the stronger all-round choice": a qualifier may sit between the comparative and the choice word. */
const QUALIFIER = "(?:(?:all-round|all-around|overall|everyday|default)\\s+)?"
const ADVERB = "(?:(?:still|generally|usually|often|clearly|overall)\\s+)?"
const EVERYONE = "(?!most\\b|everyday\\b|everyone\\b|general\\b|regular\\b|you\\b|an?\\b)"
const ASPECT = `${EVERYONE}([\\p{L}\\p{N}&'’-]+(?:\\s+(?!(?:and|but|while|whereas|if|so|though|although|than|with|which|because|in|at|on|for|to|from|across|near|compared|outside|within|beyond|during|after)\\b)[\\p{L}\\p{N}&'’-]+){0,2})`
const ASPECT_LINK = "\\s+(?:on|for|in|at|with|when it comes to)\\s+"

const HEDGE = /\b(?:it depends|depends on|no (?:clear|single|outright) winner|either (?:one|app|option|works|is fine)|hard to (?:pick|choose|say)|toss-up|neither)\b/iu
const CONDITIONAL_PREFIX = new RegExp(`\\b(?:if|when|unless|depending)\\b|\\bfor\\s+${EVERYONE}[^,]*,\\s*$`, "iu")
const NEGATED_PREFIX = /(?:n't|\bnot|\bnever|\bavoid|\bskip)\s+(?:\S+\s+){0,2}$/iu
const CONDITIONAL_TAIL = new RegExp(`^\\s*,?\\s*(?:if|when|unless|as long as|on|in terms of|for\\s+${EVERYONE})\\b`, "iu")
/** "choose Acme Pharmacy or PharmEasy" names options, not a pick. */
const OPTION_LIST_TAIL = /^\s*(?:(?:or|and|vs\.?|versus)\s|,\s*[^,.;]{1,40}?\s(?:or|and)\s)/iu
/** "cheaper on some items" names no aspect a marketer can act on. */
const VAGUE_ASPECT = /^(?:some|many|certain|few|select|most|other|several)\b/iu
const TRAILING_STOP_WORDS = /(?:\s+(?:the|a|an|of|to|for|in|on|its|their))+$/iu

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function termPattern(entity: EntitySpec): string {
  const terms = [entity.name, ...entity.aliases].map((term) => term.trim()).filter(Boolean).sort((a, b) => b.length - a.length)
  return `(?<!${WORD_CHAR})(?:${terms.map(escapeRegExp).join("|")})(?!${WORD_CHAR})`
}

function leanPatterns(t: string): Array<{ pattern: RegExp; imperative: boolean }> {
  const statements = [
    `${t}\\s+(?:is|remains|would be|stays)\\s+${ADVERB}(?:the|your)\\s+${COMPARATIVE}\\s+${QUALIFIER}${CHOICE}`,
    `${t}\\s+is\\s+(?:the\\s+)?better\\s+(?:${CHOICE}\\s+)?for\\s+most\\b`,
    `${t}\\s+(?:wins|edges (?:it|ahead|out)|comes out (?:ahead|on top))`,
    `(?:verdict|bottom line|winner|overall pick)\\s*[:\\-–—]\\s*${t}`,
  ]
  return [
    ...statements.map((source) => ({ pattern: new RegExp(source, "iu"), imperative: false })),
    { pattern: new RegExp(`\\b(?:recommend|pick|choose|go with|opt for|stick with)\\s+${t}`, "iu"), imperative: true },
  ]
}

function aspectPatterns(t: string): Array<{ polarity: AspectClaim["polarity"]; pattern: RegExp }> {
  const verb = "(?:(?:is|are|tends to be|can be|looks|feels|seems)\\s+)?"
  const strength = [
    `${t}\\s+${verb}${ADVERB}(?:stronger|better|cheaper|faster|more reliable|ahead|wins)${ASPECT_LINK}${ASPECT}`,
    `${t}\\s+(?:is|remains)\\s+(?:the\\s+)?(?:better|stronger|best|cheaper)\\s+(?:${CHOICE}\\s+)?(?:for|on)\\s+${ASPECT}`,
    `${t}\\s+(?:has|offers|gives)\\s+(?:better|stronger|bigger|deeper|more|lower|faster|wider|cheaper)\\s+${ASPECT}`,
  ]
  const weakness = [
    `${t}\\s+${verb}${ADVERB}(?:a bit\\s+|slightly\\s+)?(?:weaker|slower|pricier|costlier|more expensive|worse|behind|less reliable)${ASPECT_LINK}${ASPECT}`,
    `${t}\\s+(?:lags|falls short|trails)\\s+(?:behind\\s+)?(?:on|in|for)\\s+${ASPECT}`,
    `${t}\\s+(?:has|offers)\\s+(?:fewer|smaller|weaker|slower|higher|less|limited)\\s+${ASPECT}`,
  ]
  return [
    ...strength.map((source) => ({ polarity: "strength" as const, pattern: new RegExp(source, "iu") })),
    ...weakness.map((source) => ({ polarity: "weakness" as const, pattern: new RegExp(source, "iu") })),
  ]
}

function isUnconditional(sentence: string, match: RegExpExecArray, imperative: boolean): boolean {
  const prefix = sentence.slice(0, match.index)
  const tail = sentence.slice(match.index + match[0].length)
  if (CONDITIONAL_PREFIX.test(prefix) || NEGATED_PREFIX.test(prefix) || CONDITIONAL_TAIL.test(tail)) return false
  return !imperative || !OPTION_LIST_TAIL.test(tail)
}

/** Unconditional verdicts in one sentence, at most one per entity. */
export function findVerdicts(sentence: string, entities: readonly EntitySpec[]): VerdictMatch[] {
  if (HEDGE.test(sentence)) return []
  return entities.flatMap((entity) => {
    for (const { pattern, imperative } of leanPatterns(termPattern(entity))) {
      const match = pattern.exec(sentence)
      if (match && isUnconditional(sentence, match, imperative)) {
        return [{ entityId: entity.id, phrase: match[0].trim() }]
      }
    }
    return []
  })
}

/** Aspect claims ("PharmEasy is stronger on discounts") in one sentence; negated sentences are skipped by the patterns. */
export function findAspects(sentence: string, entities: readonly EntitySpec[]): AspectClaim[] {
  const claims = new Map<string, AspectClaim>()
  for (const entity of entities) {
    for (const { polarity, pattern } of aspectPatterns(termPattern(entity))) {
      const match = pattern.exec(sentence)
      if (!match || NEGATED_PREFIX.test(sentence.slice(0, match.index))) continue
      const aspect = match[1].replace(TRAILING_STOP_WORDS, "").trim().toLowerCase()
      const key = `${entity.id}|${polarity}|${aspect}`
      if (aspect && !VAGUE_ASPECT.test(aspect) && !claims.has(key)) {
        claims.set(key, { entityId: entity.id, polarity, aspect, phrase: match[0].replace(TRAILING_STOP_WORDS, "").trim() })
      }
    }
  }
  return [...claims.values()]
}

/** The one entity an answer's verdicts favour, or null when there is none or they favour more than one. */
export function answerLean(matches: readonly VerdictMatch[]): VerdictMatch | null {
  const entities = new Set(matches.map((match) => match.entityId))
  return entities.size === 1 ? matches[0] : null
}
