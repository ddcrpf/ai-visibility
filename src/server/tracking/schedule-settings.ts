import type { SessionIdentity } from "../auth/session"
import { getPool } from "../db/pool"
import { createPgRpcClient } from "../db/rpc-client"
import type { WorkerRpcClient } from "../measurement/worker/adapter"
import { withTenantRead } from "../tenant/tenant-query"

export type TrackingCadence = "weekly" | "daily"

export interface TrackingSchedule {
  cadence: TrackingCadence
  paused: boolean
  lastPeriod: string | null
  lastError: string | null
}

export interface TrackingState {
  hasReport: boolean
  schedule: TrackingSchedule | null
}

export type TrackingSaveError = "invalid" | "no-report" | "not-allowed" | "failed"

const STATE_SQL = `
  select exists(select 1 from public.study_report_pointers) as has_report,
    (select row_to_json(s) from (
      select cadence, paused, last_period, last_error from public.tracking_schedules limit 1
    ) s) as schedule`

/** Reads through RLS, so a user only ever sees their own organization's schedule. */
export function getTrackingState(identity: SessionIdentity): Promise<TrackingState> {
  return withTenantRead(identity, async (client) => {
    const row = (await client.query(STATE_SQL)).rows[0]
    const schedule = row?.schedule
    return {
      hasReport: row?.has_report === true,
      schedule: schedule
        ? { cadence: schedule.cadence, paused: schedule.paused, lastPeriod: schedule.last_period, lastError: schedule.last_error }
        : null,
    }
  })
}

function errorFor(code: string | undefined): TrackingSaveError {
  if (code === "42501") return "not-allowed"
  if (code === "P0002") return "no-report"
  return "failed"
}

/** Validates the submitted cadence and pause flag, then saves through the owner/admin-only database command. */
export async function saveTrackingSchedule(
  identity: SessionIdentity,
  input: { cadence: unknown; paused: unknown },
  rpc: WorkerRpcClient = createPgRpcClient(getPool()),
): Promise<TrackingSaveError | null> {
  if ((input.cadence !== "weekly" && input.cadence !== "daily") || typeof input.paused !== "boolean") return "invalid"
  const { error } = await rpc.rpc("set_tracking_schedule", {
    p_organization_id: identity.organizationId, p_actor_id: identity.userId, p_cadence: input.cadence, p_paused: input.paused,
  })
  return error ? errorFor((error as { code?: string }).code) : null
}
