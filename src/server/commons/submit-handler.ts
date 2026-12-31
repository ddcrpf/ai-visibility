import { brandsForQuestion, questionById } from "./catalog"
import { suggestBrands } from "./brands"
import { logCommonsFailure, refusePersonalDetails } from "./safe-request"
import type { CommonsStore } from "./store"
import { submitAnswer } from "./submit"
import { MAX_ANSWER_CHARS } from "./types"

export async function handleCommonsSubmit(
  store: CommonsStore,
  body: unknown,
  afterRead?: () => void,
): Promise<{ status: number; body: Record<string, unknown> }> {
  try {
    afterRead?.()
    const refused = refusePersonalDetails(body)
    if (refused) return { status: 400, body: { error: refused } }
    const result = await submitAnswer(store, body)
    if (!result.ok) return { status: result.status, body: { error: result.error } }
    return {
      status: 200,
      body: {
        id: result.id,
        held: result.held,
        holdMessage: result.holdMessage,
        example: result.example,
        deleteCode: result.deleteCode,
        comparison: result.comparison,
      },
    }
  } catch {
    logCommonsFailure("submit")
    return { status: 500, body: { error: "Could not submit." } }
  }
}

export function handleCommonsSuggest(
  body: unknown,
  afterRead?: () => void,
): { status: number; body: Record<string, unknown> } {
  try {
    afterRead?.()
    const refused = refusePersonalDetails(body)
    if (refused) return { status: 400, body: { error: refused } }
    const raw = body && typeof body === "object" ? body as { questionId?: unknown; answerText?: unknown } : null
    const question = typeof raw?.questionId === "string" ? questionById(raw.questionId) : null
    if (!question) return { status: 400, body: { error: "Unknown question." } }
    if (typeof raw?.answerText !== "string") return { status: 400, body: { error: "Paste the answer text." } }
    const answerText = raw.answerText.trim()
    if (answerText.length > MAX_ANSWER_CHARS) return { status: 400, body: { error: "Answer is too long." } }
    return { status: 200, body: { candidates: suggestBrands(answerText, brandsForQuestion(question.id)) } }
  } catch {
    logCommonsFailure("suggest")
    return { status: 500, body: { error: "Could not read brands." } }
  }
}
