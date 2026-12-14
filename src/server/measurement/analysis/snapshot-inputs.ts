import type { Pool } from "pg"
import type { ComparableTarget, ObservationInput, ScoreRunInput } from "./scoring"
import { LABELS_VERSION, strictOutcome, type Outcome } from "./recommendation-judge"
import { parseStudyDefinition, type StudyDefinition } from "./study-definition"

export type RunEvidence = {
  runId: string
  organizationId: string
  studyVersionId: string
  status: string
  definition: StudyDefinition | null
  /** The stored definition claims the shared shape (has a brand) whether or not it parses. */
  claimsDefinition: boolean
  targets: ComparableTarget[]
  unavailable: string[]
}

export type ScoringCounts = Pick<ScoreRunInput, "plannedByTarget" | "plannedDiscoveryByTarget" | "failedByTarget" | "observations">

type Row = Record<string, unknown>

const RUN_QUERY = `
  select r.id, r.organization_id, r.study_version_id, r.status, r.plan, v.definition
  from public.measurement_runs r
  join public.study_versions v on v.id = r.study_version_id and v.organization_id = r.organization_id
  where r.id = $1`

const TASKS_QUERY = `
  select t.id, t.target_key, t.question_id, t.city, t.status, o.observation, l.labels
  from public.measurement_tasks t
  left join public.measurement_observations o on o.task_id = t.id
  left join public.measurement_answer_labels l on l.task_id = t.id and l.labels_version = $3
  where t.run_id = $1 and t.organization_id = $2
  order by t.target_key, t.question_id, t.city, t.repetition, t.id`

const FAILED_STATUSES = new Set(["failed", "cancelled"])

function isRecord(value: unknown): value is Row {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function targetsOf(value: unknown): ComparableTarget[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => (isRecord(item) && typeof item.key === "string"
    ? [{
      key: item.key, connectorId: String(item.connectorId ?? ""), connectorVersion: String(item.connectorVersion ?? ""),
      model: typeof item.model === "string" ? item.model : null,
      sourceClass: typeof item.sourceClass === "string" ? item.sourceClass : undefined,
    }]
    : []))
}

function keysOf(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => (isRecord(item) && typeof item.key === "string" ? [item.key] : []))
}

export async function loadRun(pool: Pick<Pool, "query">, runId: string): Promise<RunEvidence | null> {
  const { rows } = await pool.query(RUN_QUERY, [runId])
  const row = rows[0] as Row | undefined
  if (!row) return null
  const plan = isRecord(row.plan) ? row.plan : {}
  return {
    runId: String(row.id),
    organizationId: String(row.organization_id),
    studyVersionId: String(row.study_version_id),
    status: String(row.status),
    definition: parseStudyDefinition(row.definition),
    claimsDefinition: isRecord(row.definition) && "brand" in row.definition,
    targets: targetsOf(plan.targets),
    unavailable: keysOf(plan.unavailable),
  }
}

function citationsOf(value: unknown): ObservationInput["citations"] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => (isRecord(item) && typeof item.url === "string"
    ? [{ url: item.url, title: typeof item.title === "string" ? item.title : "" }]
    : []))
}

/** Entity ids whose stored label has the given strict outcome; undefined when the answer has no label. */
function idsWith(labels: unknown, outcome: Outcome): string[] | undefined {
  if (!isRecord(labels) || !Array.isArray(labels.entities)) return undefined
  return labels.entities.flatMap((entity) => (isRecord(entity) && typeof entity.id === "string" && strictOutcome(entity) === outcome
    ? [entity.id]
    : []))
}

function toObservation(row: Row, definition: StudyDefinition): ObservationInput {
  const questionId = String(row.question_id)
  const question = definition.questions.find((candidate) => candidate.id === questionId)
  if (!question) throw new Error(`Question ${questionId} is not in the study definition`)
  const observation = row.observation as Row
  return {
    taskId: String(row.id),
    targetKey: String(row.target_key),
    questionId,
    questionKind: question.kind,
    ...(typeof row.city === "string" ? { city: row.city } : {}),
    answerText: typeof observation.answerText === "string" ? observation.answerText : "",
    citations: citationsOf(observation.citations),
    ...(idsWith(row.labels, "yes") === undefined ? {} : { recommended: idsWith(row.labels, "yes"), unclear: idsWith(row.labels, "unclear") }),
  }
}

function increment(counts: Record<string, number>, key: string): void {
  counts[key] = (counts[key] ?? 0) + 1
}

export async function loadScoringCounts(pool: Pick<Pool, "query">, run: RunEvidence, definition: StudyDefinition): Promise<ScoringCounts> {
  const { rows } = await pool.query(TASKS_QUERY, [run.runId, run.organizationId, LABELS_VERSION])
  const plannedByTarget: Record<string, number> = Object.fromEntries(run.targets.map((target) => [target.key, 0]))
  const plannedDiscoveryByTarget: Record<string, number> = {}
  const failedByTarget: Record<string, number> = {}
  const observations: ObservationInput[] = []
  const discoveryIds = new Set(definition.questions.filter((question) => question.kind === "discovery").map((question) => question.id))
  for (const row of rows as Row[]) {
    const targetKey = String(row.target_key)
    increment(plannedByTarget, targetKey)
    if (discoveryIds.has(String(row.question_id))) increment(plannedDiscoveryByTarget, targetKey)
    if (FAILED_STATUSES.has(String(row.status))) increment(failedByTarget, targetKey)
    if (isRecord(row.observation)) observations.push(toObservation(row, definition))
  }
  return { plannedByTarget, plannedDiscoveryByTarget, failedByTarget, observations }
}
