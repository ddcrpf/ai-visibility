import { cityById, questionById, renderQuestionText } from "./catalog"
import { compareAnswer } from "./compare"
import { createDeleteCode, hashDeleteCode } from "./delete-code"
import { holdMessage, moderateSubmission } from "./moderation"
import { newAnswerId, type CommonsStore } from "./store"
import type { StoredAnswer } from "./types"
import { HEADLINE_RULE, SCHEMA_VERSION } from "./types"
import { validateSubmit } from "./validate"

export async function submitAnswer(store: CommonsStore, body: unknown, today = new Date()) {
  const parsed = validateSubmit(body)
  if (!parsed.ok) return { ok: false as const, status: 400, error: parsed.error }
  const question = questionById(parsed.value.questionId)!
  const city = cityById(parsed.value.cityId)!
  const evidenceType = question.example ? "example" as const : "volunteer" as const
  const existing = await store.list(evidenceType)
  const answeredOn = today.toISOString().slice(0, 10)
  const decision = moderateSubmission({
    answerText: parsed.value.answerText,
    questionId: question.id,
    cityId: city.id,
    cityName: city.name,
    answeredOn,
    existing,
  })
  const deleteCode = createDeleteCode()
  const row: StoredAnswer = {
    id: newAnswerId(),
    schemaVersion: SCHEMA_VERSION,
    questionId: question.id,
    questionVersion: question.version,
    questionText: renderQuestionText(question, city.name),
    questionKind: question.kind,
    answerText: parsed.value.answerText,
    assistant: parsed.value.assistant,
    cityId: city.id,
    cityName: city.name,
    countryCode: city.country,
    countryName: city.countryName,
    answeredOn,
    evidenceType,
    labels: parsed.labels,
    labelsVersion: parsed.labels.labelsVersion,
    labelledBy: "submitter",
    judgeLabels: null,
    judgeLabelsVersion: null,
    moderationStatus: decision.status,
    moderationReason: decision.reason,
    deleteCodeHash: hashDeleteCode(deleteCode),
    unknownBrandsPending: parsed.labels.brands.some((brand) => !brand.known),
    signedIn: parsed.value.signedIn,
    consentNoticeVersion: parsed.value.consentNoticeVersion,
    modelName: null,
    headlineRule: HEADLINE_RULE,
    reviewFlag: decision.reviewFlag,
  }
  await store.insert(row)
  const pool = await store.listPublic(evidenceType)
  const comparison = decision.status === "accepted" ? compareAnswer(row, pool) : null
  return {
    ok: true as const,
    id: row.id,
    held: decision.status === "held",
    holdMessage: decision.status === "held" ? holdMessage(decision.reason) : null,
    evidenceType,
    example: evidenceType === "example",
    deleteCode,
    comparison,
    answeredOn,
  }
}

export function clientIp(request: Request): string {
  if (process.env.APP_COMMONS_TRUST_PROXY === "true") {
    const forwarded = request.headers.get("x-forwarded-for")
    if (forwarded) return forwarded.split(",")[0]!.trim() || "unknown"
  }
  return "local"
}
