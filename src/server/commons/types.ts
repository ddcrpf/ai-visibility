export const SCHEMA_VERSION = "commons-v1"
export const HEADLINE_RULE = "top-pick-v1"
export const SUBMITTER_LABELS_VERSION = "commons-submitter-v1"
export const QUESTIONS_VERSION = "questions-v1"
export const BRANDS_VERSION = "brands-v1"
export const CITIES_VERSION = "cities-v1"

export const ASSISTANTS = ["chatgpt", "claude", "gemini"] as const
export type Assistant = (typeof ASSISTANTS)[number]

export const QUESTION_KINDS = ["same-wording", "city-named"] as const
export type QuestionKind = (typeof QUESTION_KINDS)[number]

export const EVIDENCE_TYPES = ["example", "volunteer", "api"] as const
export type EvidenceType = (typeof EVIDENCE_TYPES)[number]

export const MODERATION_STATUSES = ["accepted", "held", "rejected"] as const
export type ModerationStatus = (typeof MODERATION_STATUSES)[number]

export const SIGNED_IN_VALUES = ["yes", "no", "not_sure"] as const
export type SignedIn = (typeof SIGNED_IN_VALUES)[number]

export type SampleBand = "hidden" | "counts" | "percent"

export type BrandSpec = {
  id: string
  name: string
  aliases: readonly string[]
}

export type QuestionSpec = {
  id: string
  version: number
  kind: QuestionKind
  example: boolean
  text: string
  need: string
  fitHints: readonly string[]
}

export type CityRecord = {
  id: string
  name: string
  ascii: string
  country: string
  countryName: string
  admin1: string
  lat: number
  lon: number
  population: number
}

export type SubmitterBrandLabel = {
  id: string | null
  name: string
  known: boolean
  recommended: "yes" | "no"
  topPick: boolean
}

export type SubmitterLabels = {
  labelsVersion: typeof SUBMITTER_LABELS_VERSION
  labelledBy: "submitter"
  brands: SubmitterBrandLabel[]
}

export type StoredAnswer = {
  id: string
  schemaVersion: string
  questionId: string
  questionVersion: number
  questionText: string
  questionKind: QuestionKind
  answerText: string
  assistant: Assistant
  cityId: string
  cityName: string
  countryCode: string
  countryName: string
  answeredOn: string
  evidenceType: EvidenceType
  labels: SubmitterLabels | null
  labelsVersion: string | null
  labelledBy: string | null
  judgeLabels: unknown
  judgeLabelsVersion: string | null
  moderationStatus: ModerationStatus
  moderationReason: string | null
  deleteCodeHash: string | null
  unknownBrandsPending: boolean
  signedIn: SignedIn | null
  consentNoticeVersion: string | null
  modelName: string | null
  headlineRule: string
  reviewFlag: string | null
  answerHash?: string | null
}

export type PublicAnswer = Omit<StoredAnswer, "answerText" | "deleteCodeHash" | "judgeLabels">

export const OTHER_NAMES = "Other names"

export type PublicLabel = {
  name: string
  recommended: "yes" | "no"
  topPick: boolean
}

export const EXAMPLE_CITY_IDS = [
  "1275339", // Mumbai
  "1273294", // Delhi
  "1277333", // Bengaluru
  "1269843", // Hyderabad, India
  "1264527", // Chennai
  "1275004", // Kolkata
  "1259229", // Pune
  "1279233", // Ahmedabad
] as const

export const MAX_ANSWER_CHARS = 8000
export const MIN_ANSWER_CHARS = 40
export const MAX_BRAND_NAME_CHARS = 60
export const MAX_BRANDS_PER_ANSWER = 12
