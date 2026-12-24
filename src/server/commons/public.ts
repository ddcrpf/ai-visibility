import { compareAnswer } from "./compare"
import { publicLabels } from "./privacy"
import type { StoredAnswer } from "./types"

/** Public JSON never includes answer text, delete hashes, or label evidence quotes. */
export function publicAnswerView(row: StoredAnswer, pool: readonly StoredAnswer[]) {
  const accepted = row.moderationStatus === "accepted" && !row.unknownBrandsPending
  return {
    id: row.id,
    questionId: row.questionId,
    questionText: row.questionText,
    questionKind: row.questionKind,
    assistant: row.assistant,
    cityName: row.cityName,
    countryName: row.countryName,
    answeredOn: row.answeredOn,
    evidenceType: row.evidenceType,
    example: row.evidenceType === "example",
    held: !accepted,
    labels: publicLabels(row.labels),
    comparison: accepted ? compareAnswer(row, pool) : null,
  }
}
