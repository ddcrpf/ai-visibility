"use client"

import { useMemo, useState } from "react"

import { generateQuestions } from "@/lib/question-library/generate"
import type { BuyerIntent, GeneratedQuestion, LibraryInput } from "@/lib/question-library/types"

type Override = { selected?: boolean; text?: string }

/**
 * Generated questions plus the customer's choices. Overrides are keyed by the stable question key, so a deselection
 * or edit survives changes to other inputs (brand, use cases, Hinglish).
 */
export function useReviewedQuestions(input: LibraryInput) {
  const generated = useMemo(() => generateQuestions(input), [input])
  const [overrides, setOverrides] = useState<Record<string, Override>>({})
  const [custom, setCustom] = useState<GeneratedQuestion[]>([])

  const questions = useMemo(() => [
    ...generated.map((question) => ({ ...question, ...overrides[question.key] })),
    ...custom.map((question) => ({ ...question, ...overrides[question.key] })),
  ], [generated, custom, overrides])

  const update = (key: string, change: Override) =>
    setOverrides((current) => ({ ...current, [key]: { ...current[key], ...change } }))

  const add = (intent: BuyerIntent, text: string) => {
    const intentId = `custom.${intent}.${custom.length + 1}`
    setCustom((current) => [...current, {
      key: intentId, intentId, intent, language: "en", text, selected: true,
      kind: intent === "comparison" ? "recognition" : "discovery",
    }])
  }

  return {
    questions,
    toggle: (key: string, selected: boolean) => update(key, { selected }),
    edit: (key: string, text: string) => update(key, { text }),
    add,
  }
}

/** The submitted shape: only selected, non-empty questions. The server re-checks kinds against the brand name. */
export function toSubmission(questions: readonly GeneratedQuestion[]) {
  return questions
    .filter((question) => question.selected && question.text.trim() !== "")
    .map(({ text, kind, intent, intentId, language }) => ({ text: text.trim(), kind, intent, intentId, language }))
}
