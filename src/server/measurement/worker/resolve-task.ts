import type { Pool, PoolClient } from "pg"
import type { FrozenTarget, MeasurementPlan, MeasurementTask } from "../contracts"
import type { LeasedMeasurementTask } from "./adapter"

export type Queryable = Pick<Pool | PoolClient, "query">

export interface ResolvedTask {
  plan: MeasurementPlan
  target: FrozenTarget
  task: MeasurementTask
}

const LOAD_TASK_PLAN = `
  select r.plan, t.repetition, t.city
  from public.measurement_tasks t
  join public.measurement_runs r on r.id = t.run_id and r.organization_id = t.organization_id
  where t.id = $1 and t.run_id = $2 and t.organization_id = $3`

/** Returns null unless the stored plan agrees with the leased task on organization, target, question, repetition and city. */
export async function resolveLeasedTask(query: Queryable, leased: LeasedMeasurementTask): Promise<ResolvedTask | null> {
  const { rows } = await query.query<{ plan: MeasurementPlan; repetition: number; city: string | null }>(
    LOAD_TASK_PLAN, [leased.taskId, leased.runId, leased.organizationId],
  )
  const row = rows[0]
  if (!row || row.plan?.organizationId !== leased.organizationId) return null
  const target = row.plan.targets?.find((item) => item.key === leased.targetKey)
  const task = row.plan.tasks?.find((item) =>
    item.targetKey === leased.targetKey && item.questionId === leased.questionId && item.repetition === row.repetition
    && (item.city ?? null) === (row.city ?? null))
  return target && task ? { plan: row.plan, target, task } : null
}
