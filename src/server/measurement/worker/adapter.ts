export type WorkerRpcResult = { data: unknown; error: { message?: string } | null }

export interface WorkerRpcClient {
  rpc(name: string, args: Record<string, unknown>): Promise<WorkerRpcResult>
}

export interface LeasedMeasurementTask {
  taskId: string
  organizationId: string
  runId: string
  targetKey: string
  questionId: string
  input: Record<string, unknown>
  providerKey: string
  leaseToken: string
  attempts: number
  createdAt: string
}

export type DispatchOutcome =
  | { ok: true; observation: Record<string, unknown>; usage: Record<string, unknown>; provenance: Record<string, unknown> }
  | { ok: false; errorCode: string; retryAfterSeconds?: number; usage?: Record<string, unknown>; provenance?: Record<string, unknown> }

export type FakeDispatcher = (task: LeasedMeasurementTask) => Promise<DispatchOutcome>

function requireRows<T>(result: WorkerRpcResult, operation: string): T[] {
  if (result.error) throw new Error(`${operation}: ${result.error.message ?? "database RPC failed"}`)
  if (!Array.isArray(result.data)) throw new Error(`${operation}: invalid database response`)
  return result.data as T[]
}

function requireBoolean(result: WorkerRpcResult, operation: string): boolean {
  if (result.error) throw new Error(`${operation}: ${result.error.message ?? "database RPC failed"}`)
  if (typeof result.data !== "boolean") throw new Error(`${operation}: invalid database response`)
  return result.data
}

function mapTask(row: Record<string, unknown>): LeasedMeasurementTask {
  const input = row.input
  const required = ["task_id", "organization_id", "run_id", "target_key", "question_id", "provider_key", "lease_token", "created_at"] as const
  for (const key of required) {
    if (typeof row[key] !== "string" || row[key].length === 0) throw new Error(`claim_measurement_tasks: missing ${key}`)
  }
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("claim_measurement_tasks: invalid input")
  }
  if (!Number.isSafeInteger(row.attempts) || (row.attempts as number) < 1) {
    throw new Error("claim_measurement_tasks: invalid attempts")
  }
  return {
    taskId: row.task_id as string,
    organizationId: row.organization_id as string,
    runId: row.run_id as string,
    targetKey: row.target_key as string,
    questionId: row.question_id as string,
    input: input as Record<string, unknown>,
    providerKey: row.provider_key as string,
    leaseToken: row.lease_token as string,
    attempts: row.attempts as number,
    createdAt: row.created_at as string,
  }
}

export async function claimMeasurementTasks(client: WorkerRpcClient, limit = 20): Promise<LeasedMeasurementTask[]> {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error("Worker claim limit must be 1..100")
  const rows = requireRows<Record<string, unknown>>(
    await client.rpc("claim_measurement_tasks", { p_limit: limit }),
    "claim_measurement_tasks",
  )
  return rows.map(mapTask)
}

/** One fenced transaction records attempt usage/provenance, the selected observation and the task/run transition. */
export async function settleMeasurementAttempt(
  client: WorkerRpcClient,
  task: Pick<LeasedMeasurementTask, "taskId" | "leaseToken" | "attempts">,
  outcome: DispatchOutcome,
): Promise<boolean> {
  return requireBoolean(await client.rpc("settle_measurement_attempt", {
    p_task_id: task.taskId,
    p_lease_token: task.leaseToken,
    p_attempt: task.attempts,
    p_outcome: outcome.ok ? "completed" : "failed",
    p_error_code: outcome.ok ? null : outcome.errorCode,
    p_retry_after_seconds: outcome.ok ? null : outcome.retryAfterSeconds ?? null,
    p_provenance: outcome.provenance ?? {},
    p_usage: outcome.usage ?? {},
    p_observation: outcome.ok ? outcome.observation : null,
  }), "settle_measurement_attempt")
}

/** A thrown dispatcher error settles as provider-error; `accepted` is false when the lease was fenced. */
export async function dispatchAndSettle(
  client: WorkerRpcClient,
  dispatch: FakeDispatcher,
  task: LeasedMeasurementTask,
): Promise<{ ok: boolean; accepted: boolean }> {
  let outcome: DispatchOutcome
  try {
    outcome = await dispatch(task)
  } catch {
    outcome = { ok: false, errorCode: "provider-error" }
  }
  return { ok: outcome.ok, accepted: await settleMeasurementAttempt(client, task, outcome) }
}

export async function dispatchClaimedBatch(
  client: WorkerRpcClient,
  dispatch: FakeDispatcher,
  options: { limit?: number } = {},
): Promise<{ claimed: number; completed: number; failed: number; fenced: number; taskIds: string[] }> {
  const tasks = await claimMeasurementTasks(client, options.limit)
  const outcomes = await Promise.all(tasks.map((task) => dispatchAndSettle(client, dispatch, task)))
  return {
    claimed: tasks.length,
    completed: outcomes.filter((item) => item.ok && item.accepted).length,
    failed: outcomes.filter((item) => !item.ok && item.accepted).length,
    fenced: outcomes.filter((item) => !item.accepted).length,
    taskIds: tasks.map((task) => task.taskId),
  }
}

export async function claimMeasurementOutbox(client: WorkerRpcClient, limit = 20): Promise<Record<string, unknown>[]> {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error("Outbox claim limit must be 1..100")
  return requireRows<Record<string, unknown>>(
    await client.rpc("claim_measurement_outbox", { p_limit: limit }),
    "claim_measurement_outbox",
  )
}

export async function acknowledgeMeasurementOutbox(
  client: WorkerRpcClient,
  eventId: string,
  leaseToken: string,
): Promise<boolean> {
  return requireBoolean(await client.rpc("acknowledge_measurement_outbox", {
    p_event_id: eventId,
    p_lease_token: leaseToken,
  }), "acknowledge_measurement_outbox")
}
