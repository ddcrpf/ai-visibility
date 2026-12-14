import { findAnswerLinks } from "./answer-links"
import { isMapLink } from "./places"

/** One prose sentence of an answer, without markdown, with the links written inside it. */
export type AnswerSentence = { text: string; links: string[] }

const HEADING = /^\s{0,3}#/u
/** A line that is wholly bold ("**Where Acme Pharmacy tends to win**") is a section heading, not a claim. */
const BOLD_HEADING = /^\s*(?:\*\*|__)[^*_\n]+(?:\*\*|__)\s*:?\s*$/u
const TABLE_ROW = /^\s*\|/u
const SOURCE_LINE = /^\s*(?:[-*+]\s+)?(?:\*\*|__)?(?:sources?|references?|citations?|further reading)\b/iu
const LIST_MARKER = /^\s*(?:[-*+•]|\d{1,2}[.)])\s+/u
const ATTRIBUTION = /\(\s*\[[^\]\n]*\]\([^)\s]*\)\s*\)/gu
const MARKDOWN_LINK = /\[([^\]\n]*)\]\([^)\s]*\)/gu
const BARE_URL = /https?:\/\/[^\s<>()[\]"'`]+/gu
const EMPHASIS = /\*\*|__|[*`]/gu
const SENTENCE_BREAK = /(?<=[.!?])\s+(?=[\p{Lu}\p{N}"“*[])/u
const MIN_WORDS = 4

/** Prose lines only: no headings, table rows, source lists or lines that are nothing but links. */
function proseLines(answerText: string): string[] {
  return answerText.split(/\n+/u).filter((line) => {
    if (HEADING.test(line) || BOLD_HEADING.test(line) || TABLE_ROW.test(line) || SOURCE_LINE.test(line)) return false
    return /\p{L}/u.test(line.replace(MARKDOWN_LINK, "").replace(BARE_URL, ""))
  })
}

function linksIn(raw: string): string[] {
  const urls = findAnswerLinks(raw).map((link) => link.url).filter((url) => !isMapLink(url))
  return [...new Set(urls)]
}

function plain(raw: string): string {
  return raw
    .replace(LIST_MARKER, "")
    .replace(ATTRIBUTION, "")
    .replace(MARKDOWN_LINK, "$1")
    .replace(BARE_URL, "")
    .replace(EMPHASIS, "")
    .replace(/\s+([.,;:!?])/gu, "$1")
    .replace(/\s+/gu, " ")
    .trim()
}

/**
 * The answer's prose sentences in reading order. Parenthesised source attributions are removed from the text (their
 * URLs stay as the sentence's links), so a brand named only in a cited page title is not a mention.
 */
export function answerSentences(answerText: string): AnswerSentence[] {
  return proseLines(answerText).flatMap((line) => line.split(SENTENCE_BREAK)).flatMap((raw) => {
    const text = plain(raw)
    const leadIn = text.endsWith(":")
    return leadIn || text.split(" ").length < MIN_WORDS ? [] : [{ text, links: linksIn(raw) }]
  })
}
