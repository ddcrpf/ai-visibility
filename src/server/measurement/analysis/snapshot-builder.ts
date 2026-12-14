import type { Pool } from "pg"
import { createPgRpcClient } from "../../db/rpc-client"
import { judgeFromEnv, labelRunAnswers, type AnswerJudge } from "./answer-labelling"
import { EXTRACTION_VERSION } from "./entities"
import { LABELS_VERSION, type JudgeConfig } from "./recommendation-judge"
import { SCORING_VERSION, comparabilityKey, scoreRun, type ReportSnapshotPayload } from "./scoring"
import { loadRun, loadScoringCounts, type RunEvidence } from "./snapshot-inputs"
import type { StudyDefinition } from "./study-definition"

export type SnapshotFailure = { runId: string; reason: string }

const UNPARSEABLE_DEFINITION = "unparseable-definition"
const OPAQUE_REASON = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/
/** Connection loss, serialization/deadlock, out of resources, server shutdown/restart, or a Node socket error. */
const TRANSIENT_CODE = /^(08[0-9A-Z]{3}|40001|40P01|53[0-9A-Z]{3}|57P0[1-3]|E[A-Z]+)$/

const EXISTING_SNAPSHOT = "select id from public.report_snapshots where run_id = $1"

const MISSING_SNAPSHOTS = `
  select r.id
  from public.measurement_runs r
  join public.study_versions v on v.id = r.study_version_id and v.organization_id = r.organization_id
  where r.status in ('completed', 'partial')
    and v.definition ? 'brand'
    and not exists (select 1 from public.report_snapshots s where s.run_id = r.id)
    and not exists (select 1 from app_private.report_snapshot_failures f where f.run_id = r.id)
  order by r.created_at desc
  limit $1`

/** An opaque, log-safe failure reason: a database or builder error code, never message text. */
export function snapshotFailureReason(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code
  return typeof code === "string" && OPAQUE_REASON.test(code) ? code : "build-error"
}

/** A transient failure says nothing about the run, so recording it would hide the run from every later sweep. */
function isTransient(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code
  return typeof code === "string" && TRANSIENT_CODE.test(code)
}

function codedError(message: string, code: unknown): Error {
  return Object.assign(new Error(message), { code })
}

async function existingSnapshotId(pool: Pick<Pool, "query">, runId: string): Promise<string | null> {
  const { rows } = await pool.query(EXISTING_SNAPSHOT, [runId])
  return rows[0] ? String(rows[0].id) : null
}

async function recordFailure(pool: Pool, runId: string, reason: string): Promise<void> {
  const result = await createPgRpcClient(pool).rpc("record_snapshot_failure", { p_run_id: runId, p_reason: reason })
  if (result.error) throw codedError(`record_snapshot_failure: ${result.error.message ?? "database RPC failed"}`, (result.error as { code?: unknown }).code)
}

async function buildPayload(
  pool: Pick<Pool, "query">,
  run: RunEvidence & { status: ReportSnapshotPayload["runStatus"] },
  definition: StudyDefinition,
  generatedAt: string,
): Promise<ReportSnapshotPayload> {
  const counts = await loadScoringCounts(pool, run, definition)
  const scored = scoreRun({
    ...counts,
    unavailable: run.unavailable,
    brand: definition.brand,
    competitors: definition.competitors,
    questions: definition.questions,
    ...(definition.cities ? { cities: definition.cities } : {}),
  })
  return {
    scoringVersion: SCORING_VERSION,
    extractionVersion: EXTRACTION_VERSION,
    label: "API-backed estimate",
    runId: run.runId,
    runStatus: run.status,
    studyVersionId: run.studyVersionId,
    comparabilityKey: comparabilityKey(definition, run.targets, SCORING_VERSION),
    brand: definition.brand.name,
    market: definition.market,
    language: definition.language,
    generatedAt,
    questionCount: definition.questions.length,
    ...scored,
    ...(scored.overall.brandRecommended ? { labelsVersion: LABELS_VERSION } : {}),
  }
}

async function publish(pool: Pool, payload: ReportSnapshotPayload): Promise<string> {
  const result = await createPgRpcClient(pool).rpc("publish_report_snapshot", {
    p_run_id: payload.runId,
    p_scoring_version: SCORING_VERSION,
    p_comparability_key: payload.comparabilityKey,
    p_payload: payload,
  })
  if (result.error) {
    // A concurrent builder may have won the race with a payload stamped at a different time (23505).
    const winner = await existingSnapshotId(pool, payload.runId)
    if (winner) return winner
    throw codedError(`publish_report_snapshot: ${result.error.message ?? "database RPC failed"}`, (result.error as { code?: unknown }).code)
  }
  return String(result.data)
}

function isPublishable(run: RunEvidence): run is RunEvidence & { status: ReportSnapshotPayload["runStatus"] } {
  return run.status === "completed" || run.status === "partial"
}

/**
 * Scores a finished run and publishes its immutable snapshot, first labelling its discovery answers when a judge is
 * configured. Returns the snapshot id, or null when the run
 * is not completed/partial or its study version predates the shared definition shape. A definition that
 * claims the shape but does not parse is recorded as a durable failure and thrown, so the sweep skips it.
 */
export async function buildAndPublishSnapshot(
  pool: Pool,
  runId: string,
  clock: () => Date = () => new Date(),
  judge: JudgeConfig | AnswerJudge | null = judgeFromEnv(process.env),
): Promise<string | null> {
  const run = await loadRun(pool, runId)
  if (!run || !isPublishable(run)) return null
  if (!run.definition) {
    if (!run.claimsDefinition) return null
    await recordFailure(pool, runId, UNPARSEABLE_DEFINITION)
    throw codedError("Study definition does not parse", UNPARSEABLE_DEFINITION)
  }
  const existing = await existingSnapshotId(pool, runId)
  if (existing) return existing
  // Labelling is best effort: a judge outage must not stop the named-rate report from publishing.
  if (judge) await labelRunAnswers(pool, run, run.definition, judge).catch(() => undefined)
  return publish(pool, await buildPayload(pool, run, run.definition, clock().toISOString()))
}

/**
 * Publishes finished runs that never reached afterRunTerminal (reconcile, quota or deadline closures).
 * Each failing run is recorded once with an opaque reason and then excluded from later sweeps; a transient database
 * failure is not recorded, so the next sweep retries the run.
 */
export async function publishMissingSnapshots(
  pool: Pool,
  limit = 20,
): Promise<{ published: number; failed: number; failures: SnapshotFailure[] }> {
  const { rows } = await pool.query(MISSING_SNAPSHOTS, [limit])
  let published = 0
  const failures: SnapshotFailure[] = []
  for (const row of rows) {
    const runId = String(row.id)
    try {
      if (await buildAndPublishSnapshot(pool, runId)) published += 1
    } catch (error) {
      const reason = snapshotFailureReason(error)
      failures.push({ runId, reason })
      if (!isTransient(error)) await recordFailure(pool, runId, reason).catch(() => undefined)
    }
  }
  return { published, failed: failures.length, failures }
}
