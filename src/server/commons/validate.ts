import { ASSISTANTS, MAX_ANSWER_CHARS, MAX_BRAND_NAME_CHARS, MAX_BRANDS_PER_ANSWER, MIN_ANSWER_CHARS, SIGNED_IN_VALUES, type Assistant, type SignedIn, type SubmitterLabels } from "./types"
import { SUBMITTER_LABELS_VERSION } from "./types"
import { canonicalBrandName, isKnownBrand } from "./brands"
import { brandsForQuestion, cityById, questionById } from "./catalog"
import { NOTICE_VERSION } from "./notice"

export type SubmitInput = {
  questionId: string
  answerText: string
  assistant: Assistant
  cityId: string
  recommended: string[]
  topPick: string | null
  signedIn: SignedIn | null
  consentNoticeVersion: string
}

export function parseAssistant(value: unknown): Assistant | null {
  return ASSISTANTS.find((item) => item === value) ?? null
}

export function validateSubmit(body: unknown): { ok: true; value: SubmitInput; labels: SubmitterLabels } | { ok: false; error: string } {
  if (!body || typeof body !== "object") return { ok: false, error: "Send a JSON object." }
  const raw = body as Record<string, unknown>
  const question = typeof raw.questionId === "string" ? questionById(raw.questionId) : null
  if (!question) return { ok: false, error: "Unknown question." }
  const assistant = parseAssistant(raw.assistant)
  if (!assistant) return { ok: false, error: "Pick ChatGPT, Claude or Gemini." }
  const city = typeof raw.cityId === "string" ? cityById(raw.cityId) : null
  if (!city) return { ok: false, error: "Pick a city from the search list." }
  if (typeof raw.answerText !== "string") return { ok: false, error: "Paste the answer text." }
  const answerText = raw.answerText.trim()
  if (answerText.length < MIN_ANSWER_CHARS) return { ok: false, error: `Paste at least ${MIN_ANSWER_CHARS} characters.` }
  if (answerText.length > MAX_ANSWER_CHARS) return { ok: false, error: `Keep the answer under ${MAX_ANSWER_CHARS} characters.` }
  const recommendedRaw = Array.isArray(raw.recommended) ? raw.recommended : []
  if (recommendedRaw.length > MAX_BRANDS_PER_ANSWER) return { ok: false, error: "Too many brand names." }
  const recommended: string[] = []
  for (const item of recommendedRaw) {
    if (typeof item !== "string") return { ok: false, error: "Brand names must be text." }
    const name = item.trim()
    if (!name || name.length > MAX_BRAND_NAME_CHARS) return { ok: false, error: "A brand name is empty or too long." }
    if (!recommended.includes(name)) recommended.push(name)
  }
  const topPick = typeof raw.topPick === "string" && raw.topPick.trim() ? raw.topPick.trim() : null
  if (topPick && !recommended.includes(topPick)) return { ok: false, error: "The top pick must be one of the recommended names." }
  if (raw.consentAccepted !== true) return { ok: false, error: "Tick the notice box to share this answer." }
  if (raw.ageConfirmed !== true) return { ok: false, error: "Confirm that you are 18 or older." }
  if (raw.consentNoticeVersion !== NOTICE_VERSION) return { ok: false, error: "The notice has changed. Read it again and tick the boxes." }
  let signedIn: SignedIn | null = null
  if (raw.signedIn !== undefined && raw.signedIn !== null && raw.signedIn !== "") {
    const value = SIGNED_IN_VALUES.find((item) => item === raw.signedIn)
    if (!value) return { ok: false, error: "Signed-in must be Yes, No or Not sure." }
    signedIn = value
  }
  const known = brandsForQuestion(question.id)
  const labels: SubmitterLabels = {
    labelsVersion: SUBMITTER_LABELS_VERSION,
    labelledBy: "submitter",
    brands: recommended.map((name) => {
      const canonical = canonicalBrandName(name, known)
      const spec = known.find((brand) => brand.name === canonical)
      return {
        id: spec?.id ?? null,
        name: canonical,
        known: isKnownBrand(name, known),
        recommended: "yes" as const,
        topPick: topPick !== null && canonical === canonicalBrandName(topPick, known),
      }
    }),
  }
  return {
    ok: true,
    value: {
      questionId: question.id, answerText, assistant, cityId: city.id, recommended, topPick,
      signedIn, consentNoticeVersion: NOTICE_VERSION,
    },
    labels,
  }
}
