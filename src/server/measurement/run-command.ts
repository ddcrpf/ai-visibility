import type { MeasurementPlan } from "./contracts"

export interface RunWorkLimitPolicy {
  version: "measurement-limits-v1"
  maxTasks: number
  maxQuestions: number
  maxRepetitions: number
}

/** Must be populated only from verified server identity and server-owned policy. */
export interface TrustedRunContext {
  actorId: string
  organizationId: string
  studyVersionId: string
  idempotencyKey: string
  policy: RunWorkLimitPolicy
}

export interface RunCommandResult {
  runId: string
  created: boolean
}

export interface RunCommandRpc {
  rpc(
    functionName: "create_measurement_run",
    args: {
      p_organization_id: string
      p_actor_id: string
      p_study_version_id: string
      p_idempotency_key: string
      p_plan: MeasurementPlan
      p_policy: RunWorkLimitPolicy
    },
  ): Promise<{
    data: { run_id: string; created: boolean }[] | null
    error: { code?: string; message: string } | null
  }>
}

function positiveInteger(value: number, field: string): void {
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`${field} must be a positive integer`)
}

/**
 * Adapter for the public-schema RPC, granted only to service_role. It deliberately accepts no hash:
 * PostgreSQL derives retry identity from normalized plan inputs and policy.
 * Authentication/organization claims must be verified before constructing context.
 */
export async function createMeasurementRun(
  rpc: RunCommandRpc,
  context: TrustedRunContext,
  plan: MeasurementPlan,
): Promise<RunCommandResult> {
  if (!context.actorId.trim() || !context.organizationId.trim() || !context.studyVersionId.trim()) {
    throw new Error("Trusted actor, organization, and study version are required")
  }
  if (!context.idempotencyKey.trim() || context.idempotencyKey.length > 200) {
    throw new Error("Idempotency key must contain 1 to 200 characters")
  }
  if (plan.organizationId !== context.organizationId || plan.studyVersionId !== context.studyVersionId) {
    throw new Error("Run plan organization or study version mismatch")
  }
  positiveInteger(context.policy.maxTasks, "Task limit")
  positiveInteger(context.policy.maxQuestions, "Question limit")
  positiveInteger(context.policy.maxRepetitions, "Repetition limit")
  if (plan.tasks.length === 0 || plan.tasks.length > context.policy.maxTasks) {
    throw new Error("Measurement task limit exceeded")
  }

  const { data, error } = await rpc.rpc("create_measurement_run", {
    p_organization_id: context.organizationId,
    p_actor_id: context.actorId,
    p_study_version_id: context.studyVersionId,
    p_idempotency_key: context.idempotencyKey,
    p_plan: plan,
    p_policy: context.policy,
  })
  if (error) {
    if (error.code === "23505") throw new Error("Idempotency key conflicts with a different measurement request")
    throw new Error(`Measurement run creation failed: ${error.message}`)
  }
  const row = data?.[0]
  if (!row?.run_id || typeof row.created !== "boolean") {
    throw new Error("Measurement run command returned an invalid response")
  }
  return { runId: row.run_id, created: row.created }
}
