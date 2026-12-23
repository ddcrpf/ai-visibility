import type { Pool } from "pg"
import { buildAndPublishSnapshot, publishMissingSnapshots, snapshotFailureReason } from "../../src/server/measurement/analysis/snapshot-builder"
import type { CollectionInput, MeasurementConnector } from "../../src/server/measurement/contracts"
import { createPgRpcClient } from "../../src/server/db/rpc-client"
import { connectorFor } from "../../src/server/measurement/targets"
import type { LeasedMeasurementTask } from "../../src/server/measurement/worker/adapter"
import { resolveLeasedTask } from "../../src/server/measurement/worker/resolve-task"
import { runMaintenanceTick } from "../../src/server/measurement/worker/runner"
import { runWorkerSlots } from "../../src/server/measurement/worker/slots"

export type Peaks = { global: number; provider: number; tenant: number; run: number }

/** Simulated provider latency so leases overlap and the caps are actually exercised. */
const FAKE_LATENCY_MS = 25
/** scripts/worker.ts defaults: 16 slots and maintenance once per second; idle claims poll faster to keep the test short. */
export const WORKER_SLOTS = 16
const IDLE_MS = 100
const MAINTENANCE_MS = 1000

/** Counts in-flight connector calls per scope and keeps the maxima seen. */
export function createConcurrencyProbe(latencyMs = FAKE_LATENCY_MS) {
  const peaks: Peaks = { global: 0, provider: 0, tenant: 0, run: 0 }
  const active = { global: new Map<string, number>(), provider: new Map<string, number>(), tenant: new Map<string, number>(), run: new Map<string, number>() }
  const step = (scope: keyof Peaks, key: string, delta: number) => {
    const next = (active[scope].get(key) ?? 0) + delta
    active[scope].set(key, next)
    peaks[scope] = Math.max(peaks[scope], next)
  }
  const track = (input: CollectionInput, delta: number) => {
    step("global", "all", delta)
    step("provider", input.target.connectorId, delta)
    step("tenant", input.plan.organizationId, delta)
    step("run", input.plan.runId, delta)
  }
  const wrap = (connector: MeasurementConnector): MeasurementConnector => ({
    id: connector.id,
    locationSupport: connector.locationSupport,
    async collect(input) {
      track(input, 1)
      try {
        await new Promise((resolve) => setTimeout(resolve, latencyMs))
        return await connector.collect(input)
      } finally {
        track(input, -1)
      }
    },
  })
  return { peaks, wrap }
}

export interface DrainStats {
  claimed: number
  completed: number
  failed: number
  fenced: number
  errors: number
  terminalHooks: number
  hookFailures: string[]
  sweepPublished: number
  sweepFailures: number
  queueAgeMs: number[]
}

export function emptyStats(): DrainStats {
  return {
    claimed: 0, completed: 0, failed: 0, fenced: 0, errors: 0,
    terminalHooks: 0, hookFailures: [], sweepPublished: 0, sweepFailures: 0, queueAgeMs: [],
  }
}

const OPEN_RUNS = "select count(*)::int as n from public.measurement_runs where status not in ('completed','partial','failed','cancelled')"

/** One worker process wired like scripts/worker.ts: slot dispatch with the publish-on-terminal hook, maintenance and sweep. */
export async function workerLoop(pool: Pool, probe: ReturnType<typeof createConcurrencyProbe>, stats: DrainStats, deadline: number) {
  const rpc = createPgRpcClient(pool)
  const deps = {
    rpc, enabled: true,
    resolve: (task: LeasedMeasurementTask) => {
      if (task.attempts === 1) stats.queueAgeMs.push(Math.max(0, Date.now() - Date.parse(task.createdAt)))
      return resolveLeasedTask(pool, task)
    },
    connectors: (key: string) => {
      const connector = connectorFor(key)
      return connector ? probe.wrap(connector) : null
    },
    query: (sql: string, params: unknown[]) => pool.query(sql, params),
    afterRunTerminal: async (runId: string) => {
      stats.terminalHooks += 1
      try {
        await buildAndPublishSnapshot(pool, runId)
      } catch (error) {
        stats.hookFailures.push(snapshotFailureReason(error))
      }
    },
  }
  let drained = false
  const dispatching = runWorkerSlots(deps, {
    slots: WORKER_SLOTS,
    idleMs: IDLE_MS,
    shouldStop: () => drained || Date.now() >= deadline,
    onSettled: (result) => {
      stats.claimed += 1
      if (!result.accepted) stats.fenced += 1
      else if (result.ok) stats.completed += 1
      else stats.failed += 1
    },
    onError: () => { stats.errors += 1 },
  })
  const sweep = async () => {
    const swept = await publishMissingSnapshots(pool)
    stats.sweepPublished += swept.published
    stats.sweepFailures += swept.failed
  }
  let maintainedAt = 0
  while (!drained && Date.now() < deadline) {
    if (Date.now() - maintainedAt >= MAINTENANCE_MS) {
      maintainedAt = Date.now()
      await runMaintenanceTick(rpc).catch(() => { stats.errors += 1 })
    }
    await sweep()
    drained = (await pool.query(OPEN_RUNS)).rows[0].n === 0
    if (!drained) await new Promise((resolve) => setTimeout(resolve, IDLE_MS))
  }
  await dispatching
  await sweep()
}

export function summarize(values: number[]): { mean: number; max: number } {
  if (values.length === 0) return { mean: 0, max: 0 }
  return { mean: Math.round(values.reduce((sum, value) => sum + value, 0) / values.length), max: Math.round(Math.max(...values)) }
}
