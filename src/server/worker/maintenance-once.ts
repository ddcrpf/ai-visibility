import { getPool } from "../db/pool"
import { createPgRpcClient } from "../db/rpc-client"
import { publishMissingSnapshots } from "../measurement/analysis/snapshot-builder"
import { runMaintenanceTick } from "../measurement/worker/runner"
import { enqueueDueTrackingRuns } from "../tracking/schedule-runs"

/** One pass of quota, alert, snapshot and tracking work. Provider calls stay on the long-running worker. */
export async function runMaintenanceOnce(): Promise<{ snapshots: number; trackingCreated: number; trackingFailed: number }> {
  const pool = getPool()
  const rpc = createPgRpcClient(pool)
  await runMaintenanceTick(rpc)
  const swept = await publishMissingSnapshots(pool)
  const tracked = await enqueueDueTrackingRuns(rpc)
  return { snapshots: swept.published, trackingCreated: tracked.created, trackingFailed: tracked.failed }
}
