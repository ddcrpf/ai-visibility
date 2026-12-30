export type SurfaceId = "chatgpt" | "google-ai-overviews" | "claude"
export type RunKind = "rapid" | "scheduled" | "quick"
export type OutcomeStatus = "strong" | "watch" | "weak"
export type CitationCategory = "top" | "new" | "gaining"

export interface ReportFilters {
  period: "30d" | "90d" | "all"
  market: "global" | "india" | "united-states" | "germany" | "united-kingdom"
  language: "english" | "hindi" | "german" | "spanish"
  surfaces: SurfaceId[]
}

export interface ReportScope {
  period: ReportFilters["period"]
  market: ReportFilters["market"]
  language: ReportFilters["language"]
  surfaces: SurfaceId[]
}

/** How often labelled discovery answers recommend the brand, as opposed to only naming it. */
export interface RecommendedSummary {
  /** Need-weighted score in 0–100. Null when the score could not be calculated. */
  score: number | null
  range: { low: number; high: number } | null
  answers: number
  /** Answers that recommended the brand. */
  numerator: number
  /** Decided answers behind the count. */
  denominator: number
  /** Need-weighted index in 0–1, when the snapshot stored brandIndex. */
  index?: number | null
  decided?: number
  undecided?: number
  labelled?: number
  totalAnswers?: number
}

export interface NamedSummary {
  score: number | null
  range: { low: number; high: number } | null
  answers: number
  numerator: number
  denominator: number
  index?: number | null
}

export interface AssistantHeadline {
  targetKey: string
  label: string
  fake: boolean
  status: "published" | "insufficient-coverage" | "failed" | "unavailable"
  planned: number
  observed: number
  failed: number
  recommended: RecommendedSummary | null
  named: NamedSummary | null
  labelledAnswers: number
  totalAnswers: number
}

export interface SurfaceSummary {
  id: string
  label: string
  score: number | null
  /** 95% range of the score in percent, from its answer counts; absent on sample data. */
  range?: { low: number; high: number } | null
  /** Absent when the answers behind this score were not labelled. */
  recommended?: RecommendedSummary
  named?: NamedSummary
  scoreChange: number | null
  mentions: number
  availability: "available" | "unavailable"
  explanation?: string
  status?: AssistantHeadline["status"]
  fake?: boolean
}

export interface CompetitorSummary {
  rank: number
  brand: string
  coverage: number | null
  positiveFraming: number | null
  sentiment: number | null
  mentions: number | null
  shareOfVoice: number | null
  isCurrentBrand: boolean
}

export interface SupportingPage {
  title: string
  domain: string
  url: string
}

export interface IntentOutcome {
  id: string
  label: string
  summary: string
  interpretation: string
  coverage: number
  status: OutcomeStatus
  evidenceCount: number
  surfaces: string[]
  runDate: string
  pages: SupportingPage[]
}

export interface CitationSummary {
  id: string
  title: string
  domain: string
  url: string
  count: number
  change: number | null
  category: CitationCategory
  summary: string
  evidenceCount: number
  surfaces: string[]
  runDate: string
}

export interface SourceSummary {
  label: string
  count: number
  share: number
  domains: string[]
}

export interface CitySummary {
  id: string
  name: string
  score: number | null
  /** 95% range of the score in percent, from its answer counts. */
  range?: { low: number; high: number } | null
  /** Absent when the answers behind this score were not labelled. */
  recommended?: RecommendedSummary
  named?: NamedSummary
  answers: number
  competitors: Array<{ name: string; coverage: number }>
  /** Businesses the answers named that the study does not configure, with the number of answers naming each. */
  alsoRecommended: Array<{ name: string; count: number }>
  domains: Array<{ domain: string; count: number }>
}

/** Discovery answers of one buyer intent and wording language. */
export interface IntentResult {
  id: string
  label: string
  language: "English" | "Hinglish"
  coverage: number | null
  included: number
  answers: number
  topCompetitor: { name: string; count: number } | null
  /** Answers where the brand was absent and a competitor was named. */
  lostAnswers: number
  lostQuestion: { question: string; namedInstead: string[] } | null
}

export interface PositioningAnswer {
  id: string
  question: string
  surface: string
  /** Comparisons only: who the answer explicitly favours, with the words that said so. */
  verdict: { leaning: "you" | "competitor" | "none"; name: string | null; phrase: string | null } | null
  quotes: Array<{ text: string; sources: SupportingPage[] }>
}

/** How AI assistants describe the brand when asked about it directly. */
export interface PositioningSummary {
  verdicts: { you: number; competitor: number; none: number }
  groups: Array<{ id: string; name: string | null; answers: PositioningAnswer[] }>
  /** Aspect claims across answers, most repeated first. */
  inYourFavour: Array<{ phrase: string; count: number }>
  againstYou: Array<{ phrase: string; count: number }>
}

export interface VisibilityReport {
  id: string
  brandName: string
  kind: RunKind
  generatedAt: string
  questionCount: number
  scope: ReportScope
  score: number | null
  scoreChange: number | null
  takeaway: string
  explanation: string
  scopeLocked?: boolean
  /** True only for the fixture behind APP_SAMPLE_REPORT. */
  sample?: boolean
  /** Recommended is the headline. Named is never shown under a recommended heading. */
  recommendedMeasured: boolean
  namedScore: number | null
  /** Raw named count behind namedScore, when the report has one. */
  namedCount?: { numerator: number; denominator: number } | null
  assistants: AssistantHeadline[]
  labelledAnswers: { labelled: number; total: number } | null
  rivalMeasure: "named"
  judgeHelp?: string
  metrics: {
    mentions: number | null
    mentionChange: number | null
    averagePosition: number | null
    positionChange: number | null
    shareOfVoice: number | null
    shareOfVoiceChange: number | null
  }
  trend: Array<{ date: string; series: Record<string, number> }>
  surfaces: SurfaceSummary[]
  competitors: CompetitorSummary[]
  rivalMeasureLabel: string
  outcomes: IntentOutcome[]
  citations: CitationSummary[]
  sources: SourceSummary[]
  /** Per-city breakdown of the combined score; absent or empty for reports without cities. */
  cities?: CitySummary[]
  /** Absent on snapshots from before the intent breakdown. */
  intents?: IntentResult[]
  /** Absent on snapshots from before positioning evidence. */
  positioning?: PositioningSummary
}
