import type { GroupSummary } from "./compare"
import type { EvidenceType, QuestionSpec, SampleBand } from "./types"

export type MapDotKind = "few" | "counts" | "percent" | "tie" | "neutral"

export type MapDot = {
  cityId: string
  cityName: string
  countryName: string
  lat: number
  lon: number
  answerCount: number
  band: SampleBand
  kind: MapDotKind
  hollow: boolean
  color: string
  color2: string | null
  colorName: string
  pickLabel: string | null
  caption: string
  invite: string | null
}

export type MapLegendItem = {
  name: string
  color: string
  color2: string | null
  hollow: boolean
}

export type MapCityResult = {
  cityId: string
  cityName: string
  headline: string
  note: string
  summary: GroupSummary
  assistantLines: string[]
}

export type MapPayload = {
  questionId: string
  questionText: string
  questionKind: QuestionSpec["kind"]
  example: boolean
  evidenceType: EvidenceType
  totalAnswers: number
  cities: MapDot[]
  legend: MapLegendItem[]
  results: Record<string, MapCityResult>
}
