import type { Telemetry } from "../../telemetry/telemetry"
import type { FakeDispatcher, LeasedMeasurementTask, WorkerRpcClient } from "./adapter"

interface Leased {
  task: LeasedMeasurementTask
  startedAt: number
  durationMs: number
}

function numericEntries(value: unknown): Record<string, number> {
  const usage: Record<string, number> = {}
  if (value === null || typeof value !== "object") return usage
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "number" && Number.isFinite(entry)) usage[key] = entry
  }
  return usage
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null
}

export function createTelemetryHooks(telemetry: Telemetry): { wrapDispatcher: (d: FakeDispatcher) => FakeDispatcher; wrapRpc: (r: WorkerRpcClient) => WorkerRpcClient } {
  const leased = new Map<string, Leased>()

  const wrapDispatcher = (dispatcher: FakeDispatcher): FakeDispatcher => async (task) => {
    const entry: Leased = { task, startedAt: Date.now(), durationMs: 0 }
    leased.set(task.taskId, entry)
    try {
      return await dispatcher(task)
    } finally {
      entry.durationMs = Date.now() - entry.startedAt
    }
  }

  const emit = (args: Record<string, unknown>, settled: boolean) => {
    const entry = leased.get(String(args.p_task_id))
    if (!entry) return
    const provenance = (args.p_provenance ?? {}) as Record<string, unknown>
    telemetry.attempt({
      runId: entry.task.runId,
      organizationId: entry.task.organizationId,
      taskId: entry.task.taskId,
      attempt: Number(args.p_attempt),
      targetKey: entry.task.targetKey,
      model: stringOrNull(provenance.model),
      status: settled ? (args.p_outcome === "completed" ? "completed" : "failed") : "fenced",
      errorCode: stringOrNull(args.p_error_code),
      durationMs: entry.durationMs,
      usage: numericEntries(args.p_usage),
      providerRequestId: stringOrNull(provenance.providerRequestId),
    })
  }

  const wrapRpc = (client: WorkerRpcClient): WorkerRpcClient => ({
    async rpc(name, args) {
      const result = await client.rpc(name, args)
      if (name === "settle_measurement_attempt" && !result.error) {
        try {
          emit(args, result.data === true)
        } catch {
          // Telemetry must never affect settlement.
        }
      }
      return result
    },
  })

  return { wrapDispatcher, wrapRpc }
}
