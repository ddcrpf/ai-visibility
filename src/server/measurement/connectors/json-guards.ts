import { findAnswerLinks } from "../analysis/answer-links"
import { cleanCitationUrl } from "../analysis/citations"

export function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null)
    : []
}

export function tokenCount(value: unknown): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0
}

export type Citation = { url: string; title: string; kind: "search" | "written" }

export function joinText(parts: Record<string, unknown>[]): string {
  return parts.map((part) => (typeof part.text === "string" ? part.text : "")).join("")
}

/** Inline links add at most this many citations to an answer; structured citations are never dropped. */
export const MAX_INLINE_CITATIONS = 40

function addCitation(byUrl: Map<string, Citation>, rawUrl: unknown, title: unknown, kind: Citation["kind"]): void {
  const url = typeof rawUrl === "string" ? cleanCitationUrl(rawUrl) : null
  if (url && !byUrl.has(url)) byUrl.set(url, { url, title: typeof title === "string" ? title : "", kind })
}

/**
 * Structured citations first, then links written into the answer text (markdown or bare), in order. URLs lose
 * utm_* params and are deduplicated after cleaning, so an inline copy of a structured citation is not counted twice.
 * Each is tagged "search" (structured) or "written" (in the answer text).
 */
export function collectCitations(notes: Record<string, unknown>[], answerText: string): Citation[] {
  const byUrl = new Map<string, Citation>()
  for (const note of notes) addCitation(byUrl, note.url, note.title, "search")
  const ceiling = byUrl.size + MAX_INLINE_CITATIONS
  for (const link of findAnswerLinks(answerText)) {
    if (byUrl.size >= ceiling) break
    addCitation(byUrl, link.url, link.text, "written")
  }
  return [...byUrl.values()]
}
