import { readFileSync } from "node:fs"
import { join } from "node:path"

import { questionById } from "./catalog"
import { hashAnswer } from "./answer-hash"
import type { QuestionSpec } from "./types"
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

export function moderateSubmission(input: {
  answerText: string
  questionId: string
  cityId: string
  cityName: string
  answeredOn: string
  duplicate: boolean
  dayCount: number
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
  const sample = samples[input.questionId] ?? null
  const sameAsSample = Boolean(question.example && sample && hashAnswer(input.answerText) === hashAnswer(sample))
  if (input.duplicate && !sameAsSample) {
    return { status: "held", reason: "near-duplicate", unknownBrandsPending: false, reviewFlag: null }
  }
  const reviewFlag = input.dayCount >= 12 ? "submission-burst" : null
  return { status: "accepted", reason: null, unknownBrandsPending: false, reviewFlag }
}

export function holdMessage(reason: string | null): string {
  if (reason === "near-duplicate") return "This answer was held for review because it is almost the same as an answer already stored. It is not counted yet."
  if (reason === "does-not-fit") return "This answer was held for review because it does not look like a reply to the featured question. It is not counted yet."
  if (reason === "too-short") return "This answer was held for review because it is too short to check. It is not counted yet."
  return "This answer was held for review. It is stored, and it is not counted or published yet."
}
