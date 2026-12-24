export const NOTICE_VERSION = "commons-notice-v2"

export const NOTICE_SHORT = [
  "The full answer stays private.",
  "Later labelling may send it to an AI provider.",
  "The public card shows the question, assistant, city, day and top picks.",
  "The delete code is shown once and removes the answer.",
] as const

/** Full notice. Keep this in sync with storage, public pages and the download. */
export const CONSENT_NOTICE = `We keep the question, the full answer you paste, the assistant, the city and country, the calendar day, the brands you confirm, whether you were signed in if you say, and which version of this notice you accepted. The full answer stays private. We keep it only for review and for later labelling. Later labelling may send the stored answer to an AI provider. We do not keep your name, email, IP address, or age.

If the answer is accepted, the public page and share card show the comparison, the assistant, the city and the reviewed top picks. They do not show the full answer. Unlisted names stay private until they are reviewed, and are counted as Other names.

The public dataset download includes the question, assistant, recommended brands, top pick, country, city, day, evidence type, label source and version, and the signed-in answer. It does not include the full answer, the delete code, or consent details. A city is left out of the download when that question, assistant and city have fewer than 10 accepted answers. If the country also has fewer than 10, the country is left out too.

You can delete the answer with the delete code shown once after you share. Deleting removes the stored answer text and its labels. Copies already downloaded cannot be recalled.

These are AI-generated answers shared by volunteers. They are unverified. AnswerLedger is not affiliated with OpenAI, Anthropic or Google.`

export const AGE_CONFIRMATION = "I confirm I am 18 or older."
export const CONSENT_CONFIRMATION = "I have read this notice and agree to share this answer."
