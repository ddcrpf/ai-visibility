import { findMentions, type EntitySpec } from "./entities"
import { GENERIC_WORDS, NAME_CONNECTORS } from "./generic-words"
import { cityIdOf, placeFromLink } from "./places"

/**
 * Businesses an answer recommends that the study does not configure. Deterministic and explainable: a candidate comes
 * from a bold span, the lead of a list item (either may be a link's text) or a Google Maps place, and is kept only if
 * it reads as a proper name (every word capitalised, mixed-case or numeric), is not a label ("Tip:") or heading, has at
 * least one word that is not a common word or a city, and is not the brand or a configured competitor (names and
 * aliases). Links in running prose are not candidates: they are usually sources such as news sites.
 */
const MAX_NAMES_PER_ANSWER = 25
const MAX_WORDS = 5
const MAX_LENGTH = 60

const HEADING_LINE = /^\s{0,3}#.*$/gmu
const ATTRIBUTION = /\(\s*\[[^\]\n]*\]\([^)\s]*\)\s*\)/gu
const MARKDOWN_LINK = /\[([^\]\n]*)\]\([^)\s]*\)/gu
const BOLD = /(\*\*|__)(?=\S)([^*_\n]{1,80}?)\1(\s*:)?/gu
const LIST_ITEM = /^\s*(?:[-*+•]|\d{1,2}[.)])\s+(.+)$/gmu
const LIST_LEAD_END = /\s[-–—]\s|[:(,;]|\.\s/u
const DOMAIN_LIKE = /^[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+$/u
const WORD_EDGES = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu

function clean(raw: string): string {
  return raw.replace(/[*_`"“”]/gu, "").replace(/\s+/gu, " ").trim().replace(/[\s.,;:!?]+$/u, "")
}

/** Answer text without headings or parenthesised source attributions, with each link reduced to its text. */
function plainText(answerText: string): string {
  return answerText.replace(HEADING_LINE, "").replace(ATTRIBUTION, "").replace(MARKDOWN_LINK, "$1")
}

function boldNames(text: string): string[] {
  return [...text.matchAll(BOLD)].filter((match) => !match[3] && !match[2].includes(":")).map((match) => match[2])
}

function listLeads(text: string): string[] {
  return [...text.matchAll(LIST_ITEM)].flatMap((match) => {
    const item = match[1].trim()
    if (/^(\*\*|__)/u.test(item)) return []
    const end = item.search(LIST_LEAD_END)
    return [end === -1 ? item : item.slice(0, end)]
  })
}

function placeNames(citations: readonly { url: string }[]): string[] {
  return citations.flatMap((citation) => placeFromLink(citation.url)?.name ?? [])
}

function wordsOf(name: string): string[] {
  return name.split(" ").map((word) => word.replace(WORD_EDGES, "")).filter(Boolean)
}

function isNameWord(word: string): boolean {
  return /[\p{Lu}\p{N}]/u.test(word) || NAME_CONNECTORS.has(word.toLowerCase())
}

function isCommonWord(word: string): boolean {
  const lower = word.toLowerCase()
  return GENERIC_WORDS.has(lower) || NAME_CONNECTORS.has(lower) || /^\p{N}+$/u.test(word) || cityIdOf(word) !== undefined
}

function looksLikeName(name: string): boolean {
  const words = wordsOf(name)
  if (name.length < 2 || name.length > MAX_LENGTH || words.length === 0 || words.length > MAX_WORDS) return false
  if (DOMAIN_LIKE.test(name) || /^https?:/iu.test(name) || cityIdOf(name) !== undefined) return false
  return /[\p{Lu}\p{N}]/u.test(words[0]) && words.every(isNameWord) && !words.every(isCommonWord)
}

/**
 * The key two spellings of one name share: lowercase letters and digits, without trailing category words, so
 * "RXpress Pharmacy" (a Maps place) and "RXpress" (bold in the answer) count once.
 */
export function nameKey(name: string): string {
  const words = wordsOf(name).map((word) => word.toLowerCase())
  while (words.length > 1 && GENERIC_WORDS.has(words[words.length - 1])) words.pop()
  return words.join("").replace(/[^\p{L}\p{N}]/gu, "")
}

/** Names this answer recommends besides the configured entities, one per name key (bold, list, then places). */
export function findDiscoveredNames(
  answerText: string,
  citations: readonly { url: string }[],
  configured: readonly EntitySpec[],
): string[] {
  const text = plainText(answerText)
  const candidates = [...boldNames(text), ...listLeads(text), ...placeNames(citations)]
  const byKey = new Map<string, string>()
  for (const name of candidates.map(clean)) {
    const key = nameKey(name)
    if (byKey.size >= MAX_NAMES_PER_ANSWER) break
    if (!key || byKey.has(key) || !looksLikeName(name) || findMentions(name, configured).length > 0) continue
    byKey.set(key, name)
  }
  return [...byKey.values()]
}
