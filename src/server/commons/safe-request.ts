import { findPersonalDetails } from "./privacy"

export const PERSONAL_DETAILS_ERROR = "Remove the personal details from the answer, then try again."
export const PHONE_LIKE_ERROR = "This answer contains number-like text that may be a phone number. Remove it, or confirm it is not a phone number."

export function answerTextOf(body: unknown): string | null {
  if (!body || typeof body !== "object") return null
  const value = (body as { answerText?: unknown }).answerText
  return typeof value === "string" ? value : null
}

/** Refuse personal details without echoing the matched text. */
export function refusePersonalDetails(body: unknown): string | null {
  const answerText = answerTextOf(body)
  if (!answerText) return null
  const found = findPersonalDetails(answerText)
  if (found.emails.length > 0) return PERSONAL_DETAILS_ERROR
  const allowNumberLike = Boolean(body && typeof body === "object" && (body as { allowNumberLike?: unknown }).allowNumberLike === true)
  if (found.phones.length > 0 && !allowNumberLike) return PHONE_LIKE_ERROR
  return null
}

export function logCommonsFailure(kind: string): void {
  console.error(`commons ${kind} failed`)
}
