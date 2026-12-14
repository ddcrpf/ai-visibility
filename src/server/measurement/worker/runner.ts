import type { Telemetry } from "../../telemetry/telemetry"
import type { CollectionLimits, MeasurementConnector } from "../contracts"
import { dispatchClaimedBatch, type FakeDispatcher, type LeasedMeasurementTask, type WorkerRpcClient } from "./adapter"
import { createConnectorDispatcher } from "./connector-dispatch"
import type { ResolvedTask } from "./resolve-task"
import { createTelemetryHooks } from "./telemetry-hooks"

const TERMINAL_STATUSES = new Set(["completed", "partial", "failed", "cancelled"])
const RECONCILE_LIMIT = 100

export interface WorkerTickDeps {
  rpc: WorkerRpcClient
  resolve: (task: LeasedMeasurementTask) => Promise<ResolvedTask | null>
  connectors: (targetKey: string) => MeasurementConnector | null
  /** Reads run statuses outside the service role, e.g. pool.query. */
  query: (sql: string, params: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>
  afterRunTerminal?: (runId: string) => Promise<void>
  limit?: number
  /** Overrides connectorsEnabled(); tests and the local fake target use it. */
  enabled?: boolean
  /** Overrides CONNECTOR_LIMITS for every dispatched task. */
  limits?: CollectionLimits
  /** Metadata-only per-attempt tracing; failures never affect settlement. */
  telemetry?: Telemetry
}

export interface WorkerTickResult {
  claimed: number
  completed: number
  failed: number
  fenced: number
}

const RUN_STATUSES = `
  select distinct r.id, r.status
  from public.measurement_runs r
  join public.measurement_tasks t on t.run_id = r.id
  where t.id = any($1::uuid[])`

export async function terminalRunIds(deps: WorkerTickDeps, taskIds: string[]): Promise<string[]> {
  if (taskIds.length === 0) return []
  const { rows } = await deps.query(RUN_STATUSES, [taskIds])
  return rows.filter((row) => TERMINAL_STATUSES.has(String(row.status))).map((row) => String(row.id))
}

function buildDispatcher(deps: WorkerTickDeps) {
  return createConnectorDispatcher(async (leased) => {
    const resolved = await deps.resolve(leased)
    const connector = resolved ? deps.connectors(leased.targetKey) : null
    return resolved && connector ? { ...resolved, connector } : null
  }, deps.enabled, deps.limits)
}

/** The connector dispatcher and RPC client, wrapped with per-attempt telemetry when it is configured. */
export function instrumentedDispatch(deps: WorkerTickDeps): { dispatcher: FakeDispatcher; rpc: WorkerRpcClient } {
  const hooks = deps.telemetry ? createTelemetryHooks(deps.telemetry) : null
  const dispatcher = hooks ? hooks.wrapDispatcher(buildDispatcher(deps)) : buildDispatcher(deps)
  return { dispatcher, rpc: hooks ? hooks.wrapRpc(deps.rpc) : deps.rpc }
}

export async function flushQuietly(telemetry: Telemetry | undefined): Promise<void> {
  try {
    await telemetry?.flush()
  } catch {
    // Telemetry must never fail the tick.
  }
}

async function reconcile(rpc: WorkerRpcClient): Promise<void> {
  const reconciled = await rpc.rpc("reconcile_measurement_work", { p_limit: RECONCILE_LIMIT })
  if (reconciled.error) throw new Error(`reconcile_measurement_work: ${reconciled.error.message ?? "database RPC failed"}`)
}

async function evaluateAlerts(rpc: WorkerRpcClient): Promise<void> {
  const alerts = await rpc.rpc("evaluate_operational_alerts", {})
  if (alerts.error) throw new Error(`evaluate_operational_alerts: ${alerts.error.message ?? "database RPC failed"}`)
}

/** Reconcile, claim and dispatch one batch, then evaluate alerts. */
export async function runWorkerTick(deps: WorkerTickDeps): Promise<WorkerTickResult> {
  await reconcile(deps.rpc)
  const counts = await runDispatchTick(deps)
  await evaluateAlerts(deps.rpc)
  return counts
}

/** Recovery and alerting without dispatch, for workers that dispatch through runWorkerSlots. */
export async function runMaintenanceTick(rpc: WorkerRpcClient): Promise<void> {
  await reconcile(rpc)
  await evaluateAlerts(rpc)
}

async function runDispatchTick(deps: WorkerTickDeps): Promise<WorkerTickResult> {
  const { dispatcher, rpc } = instrumentedDispatch(deps)
  let batch: Awaited<ReturnType<typeof dispatchClaimedBatch>>
  try {
    batch = await dispatchClaimedBatch(rpc, dispatcher, { limit: deps.limit })
  } finally {
    await flushQuietly(deps.telemetry)
  }
  const { taskIds, ...counts } = batch
  if (deps.afterRunTerminal) {
    for (const runId of await terminalRunIds(deps, taskIds)) await deps.afterRunTerminal(runId)
  }
  return counts
}
