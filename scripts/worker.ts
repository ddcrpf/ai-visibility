import type { Pool } from "pg"
import { getPool } from "../src/server/db/pool"
import { createPgRpcClient } from "../src/server/db/rpc-client"
import { buildAndPublishSnapshot, publishMissingSnapshots, snapshotFailureReason } from "../src/server/measurement/analysis/snapshot-builder"
import { connectorFor } from "../src/server/measurement/targets"
import { resolveLeasedTask } from "../src/server/measurement/worker/resolve-task"
import { runMaintenanceTick } from "../src/server/measurement/worker/runner"
import { runWorkerSlots } from "../src/server/measurement/worker/slots"
import { createTelemetry } from "../src/server/telemetry/telemetry"
import { enqueueDueTrackingRuns, type TrackingRpc } from "../src/server/tracking/schedule-runs"
import { parseWorkerInterval, parseWorkerSlots } from "./lib/worker-interval"

let stopping = false

process.on("SIGINT", () => { stopping = true })
process.on("SIGTERM", () => { stopping = true })

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function publishSnapshot(pool: Pool, runId: string): Promise<void> {
  try {
    await buildAndPublishSnapshot(pool, runId)
  } catch (error) {
    console.error(`snapshot failed run=${runId} reason=${snapshotFailureReason(error)}`)
  }
}

async function sweepSnapshots(pool: Pool): Promise<void> {
  try {
    const swept = await publishMissingSnapshots(pool)
    for (const { runId, reason } of swept.failures) console.error(`snapshot failed run=${runId} reason=${reason}`)
    if (swept.published > 0) console.info(`snapshots published=${swept.published}`)
  } catch (error) {
    console.error(`snapshot sweep error reason=${snapshotFailureReason(error)}`)
  }
}

async function enqueueTracking(rpc: TrackingRpc): Promise<void> {
  try {
    const tracked = await enqueueDueTrackingRuns(rpc)
    if (tracked.created + tracked.failed > 0) console.info(`tracking created=${tracked.created} failed=${tracked.failed}`)
  } catch (error) {
    console.error(`tracking error: ${messageOf(error)}`)
  }
}

async function main() {
  const intervalMs = parseWorkerInterval(process.env.WORKER_INTERVAL_MS)
  const pool = getPool()
  const rpc = createPgRpcClient(pool)
  const telemetry = createTelemetry(process.env)
  const deps = {
    rpc,
    resolve: (task: Parameters<typeof resolveLeasedTask>[1]) => resolveLeasedTask(pool, task),
    connectors: (targetKey: string) => connectorFor(targetKey),
    query: (sql: string, params: unknown[]) => pool.query(sql, params),
    telemetry,
    afterRunTerminal: (runId: string) => publishSnapshot(pool, runId),
  }
  const dispatching = runWorkerSlots(deps, {
    slots: parseWorkerSlots(process.env.WORKER_SLOTS),
    idleMs: intervalMs,
    shouldStop: () => stopping,
    onSettled: (result, task) => {
      const status = result.accepted ? (result.ok ? "completed" : "failed") : "fenced"
      console.info(`task ${status} run=${task.runId} target=${task.targetKey} attempt=${task.attempts}`)
    },
    onError: (error) => console.error(`dispatch error: ${messageOf(error)}`),
  })
  await Promise.all([dispatching, maintain(pool, rpc, intervalMs)])
  await pool.end()
}

/** Work that is not per task runs once per interval, not once per slot. */
async function maintain(pool: Pool, rpc: TrackingRpc, intervalMs: number): Promise<void> {
  while (!stopping) {
    try {
      await runMaintenanceTick(rpc)
    } catch (error) {
      console.error(`maintenance error: ${messageOf(error)}`)
    }
    await sweepSnapshots(pool)
    await enqueueTracking(rpc)
    await new Promise((resolve) => setTimeout(resolve, intervalMs))
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
