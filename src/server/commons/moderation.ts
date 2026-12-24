import { readFileSync } from "node:fs"
import { join } from "node:path"

import { questionById } from "./catalog"
import { normalizeAnswer } from "./privacy"
import type { QuestionSpec, StoredAnswer } from "./types"
import { MIN_ANSWER_CHARS } from "./types"

export type ModerationDecision = {
  status: "accepted" | "held"
  reason: string | null
  unknownBrandsPending: boolean
  reviewFlag: string | null
}

function fitsQuestion(answer: string, question: QuestionSpec, cityName: string): boolean {
  const text = answer.toLowerCase()
  if (question.kind === "city-named" && !text.includes(cityName.toLowerCase()) && !question.fitHints.some((hint) => text.includes(hint))) {
    return false
  }
  return question.fitHints.some((hint) => text.includes(hint.toLowerCase()))
}

function isSeedRow(row: StoredAnswer): boolean {
  return row.id.startsWith("example-sunscreen-") || row.id.startsWith("example-cafe-")
}

function nearDuplicate(answer: string, existing: readonly StoredAnswer[], sampleAnswer: string | null): boolean {
  const needle = normalizeAnswer(answer)
  if (sampleAnswer && needle === normalizeAnswer(sampleAnswer)) return false
  return existing.some((row) => !isSeedRow(row) && normalizeAnswer(row.answerText) === needle)
}

function submissionBurst(existing: readonly StoredAnswer[], questionId: string, cityId: string, day: string): boolean {
  const sameDay = existing.filter((row) => !isSeedRow(row) && row.questionId === questionId && row.cityId === cityId && row.answeredOn === day)
  return sameDay.length >= 12
}

export function moderateSubmission(input: {
  answerText: string
  questionId: string
  cityId: string
  cityName: string
  answeredOn: string
  existing: readonly StoredAnswer[]
}): ModerationDecision {
  const question = questionById(input.questionId)
  if (!question) return { status: "held", reason: "unknown-question", unknownBrandsPending: false, reviewFlag: null }
  if (input.answerText.trim().length < MIN_ANSWER_CHARS) {
    return { status: "held", reason: "too-short", unknownBrandsPending: false, reviewFlag: null }
  }
  if (!fitsQuestion(input.answerText, question, input.cityName)) {
    return { status: "held", reason: "does-not-fit", unknownBrandsPending: false, reviewFlag: null }
  }
  const samples = JSON.parse(readFileSync(join(process.cwd(), "data/commons/sample-answers.json"), "utf8")) as Record<string, string>
  if (nearDuplicate(input.answerText, input.existing, samples[input.questionId] ?? null)) {
    return { status: "held", reason: "near-duplicate", unknownBrandsPending: false, reviewFlag: null }
  }
  const reviewFlag = submissionBurst(input.existing, input.questionId, input.cityId, input.answeredOn) ? "submission-burst" : null
  return { status: "accepted", reason: null, unknownBrandsPending: false, reviewFlag }
}

export function holdMessage(reason: string | null): string {
  if (reason === "near-duplicate") return "This answer was held for review because it is almost the same as an answer already stored. It is not counted yet."
  if (reason === "does-not-fit") return "This answer was held for review because it does not look like a reply to the featured question. It is not counted yet."
  if (reason === "too-short") return "This answer was held for review because it is too short to check. It is not counted yet."
  return "This answer was held for review. It is stored, and it is not counted or published yet."
}
