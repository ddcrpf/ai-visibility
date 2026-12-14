/** A link written into the answer text: a markdown link `[text](url)` or a bare http(s) URL (text ""). */
export type AnswerLink = { url: string; text: string; start: number; end: number }

const MARKDOWN_LINK = /\[([^\]\n]{0,300})\]\((https?:\/\/[^\s)]{1,2048})\)/giu
const BARE_URL = /https?:\/\/[^\s<>()[\]"'`]{1,2048}/giu
const TRAILING_PUNCTUATION = /[.,;:!?]+$/u

function markdownLinks(text: string): AnswerLink[] {
  return [...text.matchAll(MARKDOWN_LINK)].map((match) => {
    const start = match.index ?? 0
    return { url: match[2], text: match[1].trim(), start, end: start + match[0].length }
  })
}

function bareUrls(text: string, taken: readonly AnswerLink[]): AnswerLink[] {
  return [...text.matchAll(BARE_URL)].flatMap((match) => {
    const start = match.index ?? 0
    if (taken.some((link) => start >= link.start && start < link.end)) return []
    const url = match[0].replace(TRAILING_PUNCTUATION, "")
    return [{ url, text: "", start, end: start + url.length }]
  })
}

/** Every link in the answer, in reading order. URLs are returned as written; callers clean and validate them. */
export function findAnswerLinks(text: string): AnswerLink[] {
  const links = markdownLinks(text)
  return [...links, ...bareUrls(text, links)].sort((a, b) => a.start - b.start)
}
