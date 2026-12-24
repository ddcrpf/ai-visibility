import { readFileSync } from "node:fs"
import { join } from "node:path"

import { brandsForQuestion, questionById } from "./catalog"
import { isKnownBrand } from "./brands"
import { containsEmailOrPhone, containsLink, normalizeAnswer } from "./privacy"
import type { QuestionSpec, StoredAnswer, SubmitterLabels } from "./types"
import { MIN_ANSWER_CHARS } from "./types"

export type ModerationDecision = {
  status: "accepted" | "held"
  reason: string | null
  unknownBrandsPending: boolean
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

function brandBurst(topPick: string | null, existing: readonly StoredAnswer[], questionId: string, cityId: string): boolean {
  if (!topPick) return false
  const recent = existing.filter((row) => !isSeedRow(row) && row.questionId === questionId && row.cityId === cityId).slice(-8)
  if (recent.length < 5) return false
  const same = recent.filter((row) => row.labels?.brands.some((brand) => brand.topPick && brand.name === topPick)).length
  return same >= 5
}

export function moderateSubmission(input: {
  answerText: string
  questionId: string
  cityId: string
  cityName: string
  labels: SubmitterLabels
  existing: readonly StoredAnswer[]
}): ModerationDecision {
  const question = questionById(input.questionId)
  if (!question) return { status: "held", reason: "unknown-question", unknownBrandsPending: false }
  if (input.answerText.trim().length < MIN_ANSWER_CHARS) {
    return { status: "held", reason: "too-short", unknownBrandsPending: false }
  }
  if (containsLink(input.answerText)) return { status: "held", reason: "link", unknownBrandsPending: false }
  if (containsEmailOrPhone(input.answerText)) return { status: "held", reason: "personal-detail", unknownBrandsPending: false }
  if (!fitsQuestion(input.answerText, question, input.cityName)) {
    return { status: "held", reason: "does-not-fit", unknownBrandsPending: false }
  }
  const samples = JSON.parse(readFileSync(join(process.cwd(), "data/commons/sample-answers.json"), "utf8")) as Record<string, string>
  if (nearDuplicate(input.answerText, input.existing, samples[input.questionId] ?? null)) {
    return { status: "held", reason: "near-duplicate", unknownBrandsPending: false }
  }
  const known = brandsForQuestion(input.questionId)
  const unknown = input.labels.brands.some((brand) => brand.recommended === "yes" && !isKnownBrand(brand.name, known))
  const topPick = input.labels.brands.find((brand) => brand.topPick)?.name ?? null
  if (brandBurst(topPick, input.existing, input.questionId, input.cityId)) {
    return { status: "held", reason: "brand-burst", unknownBrandsPending: unknown }
  }
  if (unknown) return { status: "held", reason: "unknown-brand", unknownBrandsPending: true }
  return { status: "accepted", reason: null, unknownBrandsPending: false }
}

export function holdMessage(reason: string | null): string {
  if (reason === "link") return "This answer was held for review because it contains a link. It is stored, and it is not counted or published yet."
  if (reason === "personal-detail") return "This answer was held for review because it looks like it contains an email address or phone number. Remove personal details and try again, or wait for review."
  if (reason === "near-duplicate") return "This answer was held for review because it is almost the same as an answer already stored. It is not counted yet."
  if (reason === "brand-burst") return "This answer was held for review because several recent answers from this city named the same top pick. It is not counted yet."
  if (reason === "unknown-brand") return "This answer was held for review because a recommended name is not on the known list. Unknown names stay out of public results until they are approved."
  if (reason === "does-not-fit") return "This answer was held for review because it does not look like a reply to the featured question. It is not counted yet."
  if (reason === "too-short") return "This answer was held for review because it is too short to check. It is not counted yet."
  return "This answer was held for review. It is stored, and it is not counted or published yet."
}
