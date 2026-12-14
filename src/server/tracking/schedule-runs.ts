import { parseStudyDefinition } from "../measurement/analysis/study-definition"
import type { MeasurementTarget } from "../measurement/contracts"
import type { RunCommandRpc } from "../measurement/run-command"
import { TARGET_REGISTRY } from "../measurement/targets"
import type { WorkerRpcClient } from "../measurement/worker/adapter"
import { createRunForDefinition } from "../reports/create-run"

export type TrackingRpc = WorkerRpcClient & RunCommandRpc

interface DueTrackingRun {
  organization_id: string
  study_version_id: string
  brand_id: string
  actor_id: string
  cadence: string
  period: string
  definition: unknown
}

export interface TrackingTickResult {
  created: number
  existing: number
  failed: number
}

const DUE_LIMIT = 50

/** One key per organization, cadence and period: run creation is unique per key, so a period gets at most one run. */
export function trackingIdempotencyKey(cadence: string, period: string): string {
  return `tracking:${cadence}:${period}`
}

/** Opaque codes only; provider or database messages never reach the schedule row. */
export function trackingFailureCode(error: unknown): string {
  const message = error instanceof Error ? error.message : ""
  if (message.includes("No eligible targets")) return "no-eligible-target"
  if (message.includes("Idempotency key conflicts")) return "idempotency-conflict"
  if (message.includes("membership required")) return "membership-required"
  return "run-creation-failed"
}

async function enqueueOne(rpc: TrackingRpc, row: DueTrackingRun, registry: readonly MeasurementTarget[]) {
  const definition = parseStudyDefinition(row.definition)
  if (!definition) return { runId: null, created: false, error: "invalid-study" }
  try {
    const run = await createRunForDefinition(rpc, {
      organizationId: row.organization_id, actorId: row.actor_id, studyVersionId: row.study_version_id, brandId: row.brand_id,
    }, definition, registry, trackingIdempotencyKey(row.cadence, row.period))
    return { runId: run.runId, created: run.created, error: null }
  } catch (error) {
    return { runId: null, created: false, error: trackingFailureCode(error) }
  }
}

/** Creates (or finds) the current period's run for every due schedule and records the outcome on the schedule. */
export async function enqueueDueTrackingRuns(
  rpc: TrackingRpc,
  registry: readonly MeasurementTarget[] = TARGET_REGISTRY(),
): Promise<TrackingTickResult> {
  const due = await rpc.rpc("due_tracking_runs", { p_limit: DUE_LIMIT })
  if (due.error || !Array.isArray(due.data)) throw new Error(`due_tracking_runs: ${due.error?.message ?? "invalid database response"}`)
  const result: TrackingTickResult = { created: 0, existing: 0, failed: 0 }
  for (const row of due.data as DueTrackingRun[]) {
    const outcome = await enqueueOne(rpc, row, registry)
    if (outcome.error) result.failed += 1
    else if (outcome.created) result.created += 1
    else result.existing += 1
    const recorded = await rpc.rpc("record_tracking_run", {
      p_organization_id: row.organization_id, p_period: row.period, p_run_id: outcome.runId, p_error: outcome.error,
    })
    if (recorded.error) throw new Error(`record_tracking_run: ${recorded.error.message ?? "database RPC failed"}`)
  }
  return result
}
