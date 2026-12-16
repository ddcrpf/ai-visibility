export type SourceClass = "provider-api" | "licensed-feed"

/**
 * Finest place a collector can send as a vendor location parameter.
 * A city named in the question is a separate fact: a country-only collector can still
 * be run once per city, with the city written into the prompt, and the result keeps that city.
 */
export type LocationSupport = "none" | "country" | "city"

/**
 * Stored as the answer when the surface showed no AI answer for the search (Google showed no AI Overview). It counts
 * as collected for coverage and is reported as "how often an answer appeared"; it is never scored as an answer.
 */
export const NO_ANSWER_SHOWN = "[no AI answer shown]"

export interface MeasurementTarget {
  key: string
  connectorId: string
  connectorVersion: string
  sourceClass: SourceClass
  model: string | null
  enabled: boolean
  markets: readonly string[]
  languages: readonly string[]
  supportsCitations: boolean
  /** Vendor location parameter. Omitted on older targets; collectors declare it themselves. */
  locationSupport?: LocationSupport
}

export type FrozenTarget = Omit<MeasurementTarget, "markets" | "languages"> & {
  readonly markets: readonly string[]
  readonly languages: readonly string[]
}

export interface MeasurementQuestion {
  id: string
  text: string
}

export interface PlanRequest {
  runId: string
  organizationId: string
  studyVersionId: string
  market: string
  language: string
  targetSelection: "all" | readonly string[]
  questions: readonly MeasurementQuestion[]
  repetitions: number
  maxTasks: number
  /** City ids from the launch list; when present the plan has one task per question x target x city. */
  cities?: readonly string[]
}

export type UnavailableReason =
  | "unknown-target"
  | "disabled"
  | "unsupported-market"
  | "unsupported-language"

export interface UnavailableTarget {
  key: string
  reason: UnavailableReason
}

export interface MeasurementTask {
  key: string
  targetKey: string
  questionId: string
  questionText: string
  repetition: number
  city?: string
}

export interface MeasurementPlan {
  runId: string
  organizationId: string
  studyVersionId: string
  market: string
  language: string
  targets: readonly FrozenTarget[]
  unavailable: readonly UnavailableTarget[]
  tasks: readonly MeasurementTask[]
  cities?: readonly string[]
}

export interface CollectionLimits {
  version: "connector-limits-v1"
  maxRequests: number
  maxSearchCalls: number
  maxOutputTokens: number
  maxRetries: number
}

export interface ProviderUsage {
  requests: number
  inputTokens: number
  outputTokens: number
  searchCalls: number
}

/** Connectors call admitRequest() before every outgoing provider request, including SDK/transport retries. */
export interface RequestBudget {
  readonly limits: CollectionLimits
  admitRequest(): void
  recordUsage(usage: Partial<Omit<ProviderUsage, "requests">>): void
}

export interface CollectionInput {
  plan: MeasurementPlan
  target: FrozenTarget
  task: MeasurementTask
  budget?: RequestBudget
}

export interface MeasurementConnector {
  id: string
  locationSupport: LocationSupport
  collect(input: CollectionInput): Promise<unknown>
}

export interface MeasurementObservation {
  taskKey: string
  targetKey: string
  connectorId: string
  connectorVersion: string
  sourceClass: SourceClass
  model: string | null
  market: string
  language: string
  /** The task's city id; absent for plans without cities. */
  city?: string
  answerText: string
  /** kind: "search" for a citation the provider returned as structured data, "written" for a link in the answer text. */
  citations: readonly { url: string; title: string; kind?: "search" | "written" }[]
  /** The model the provider says answered; null when the source does not expose it. Absent before 2026-11-15. */
  returnedModel?: string | null
  /** The vendor's cache header for this capture ("hit" means a replayed page, which is not a new answer). */
  vendorCache?: string | null
  /** The surface showed paid placements beside the answer; they are never part of the answer text. */
  adsShown?: boolean
  usage: { inputTokens: number; outputTokens: number; searchCalls: number }
  providerRequestId: string | null
  collectedAt: string
}

export type ConnectorFailureCode =
  | "rate-limited"
  | "authentication"
  | "policy-denied"
  | "timeout"
  | "budget-exhausted"

export type TaskErrorCode =
  | "connector-unavailable"
  | "provider-error"
  | "invalid-observation"
  | ConnectorFailureCode

export interface LocalTaskResult {
  taskKey: string
  status: "completed" | "failed"
  observation?: MeasurementObservation
  errorCode?: TaskErrorCode
}

export interface LocalRunResult {
  status: "completed" | "partial" | "failed"
  tasks: readonly LocalTaskResult[]
  unavailable: readonly UnavailableTarget[]
}
