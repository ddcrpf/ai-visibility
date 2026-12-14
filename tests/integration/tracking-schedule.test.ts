import { Pool } from "pg"
import { afterAll, describe, expect, it } from "vitest"
import { getVisibilityReport } from "../../src/features/reporting/queries"
import { defaultReportFilters } from "../../src/features/reporting/search-params"
import type { SessionIdentity } from "../../src/server/auth/session"
import { createMigratedDatabase } from "../../src/server/db/disposable-db"
import { getPool } from "../../src/server/db/pool"
import { createPgRpcClient } from "../../src/server/db/rpc-client"
import { buildAndPublishSnapshot } from "../../src/server/measurement/analysis/snapshot-builder"
import { connectorFor } from "../../src/server/measurement/targets"
import { resolveLeasedTask } from "../../src/server/measurement/worker/resolve-task"
import { runWorkerTick } from "../../src/server/measurement/worker/runner"
import { startReport } from "../../src/server/reports/start-report"
import { enqueueDueTrackingRuns } from "../../src/server/tracking/schedule-runs"
import { getTrackingState, saveTrackingSchedule } from "../../src/server/tracking/schedule-settings"
import { assertProjectContainer, dropDatabase } from "./disposable-db"

let databaseName: string | undefined
const pools: Pool[] = []

async function drain(pool: Pool): Promise<void> {
  const rpc = createPgRpcClient(pool)
  for (let tick = 0; tick < 20; tick += 1) {
    await runWorkerTick({
      rpc, enabled: true,
      resolve: (task) => resolveLeasedTask(pool, task),
      connectors: (key) => connectorFor(key),
      query: (sql, params) => pool.query(sql, params),
      afterRunTerminal: async (runId) => { await buildAndPublishSnapshot(pool, runId) },
    })
    const open = await pool.query("select count(*)::int as n from public.measurement_runs where status not in ('completed','partial','failed','cancelled')")
    if (open.rows[0].n === 0) return
  }
  throw new Error("runs did not finish")
}

describe("recurring tracking against Postgres", () => {
  afterAll(async () => {
    await Promise.all(pools.map((pool) => pool.end()))
    if (process.env.DATABASE_URL?.includes("m7task14_tracking_")) await getPool().end()
    if (databaseName) {
      const name = databaseName
      databaseName = undefined
      await dropDatabase(name)
    }
  })

  it("creates one run per period from the schedule and compares it with the previous report", async () => {
    await assertProjectContainer()
    databaseName = `m7task14_tracking_${process.pid}_${Date.now()}`
    const connectionString = await createMigratedDatabase(databaseName)
    process.env.DATABASE_URL = connectionString
    process.env.APP_FAKE_CONNECTORS = "true"
    const admin = new Pool({ connectionString })
    pools.push(admin, new Pool({ connectionString }), new Pool({ connectionString }))
    const rpc = createPgRpcClient(admin)
    const onboarded = await rpc.rpc("onboard_organization", { p_clerk_org_id: "dev_tracking", p_clerk_user_id: "tracker", p_name: "Tracking Org" })
    const identity: SessionIdentity = { userId: "tracker", clerkOrgId: "dev_tracking", organizationId: String(onboarded.data) }

    expect(await saveTrackingSchedule(identity, { cadence: "weekly", paused: false })).toBe("no-report")
    await startReport(identity, {
      brandName: "Trackbrand", competitors: ["Rivalco"], market: "IN", language: "en", targetKeys: ["fake-web"],
      cities: ["delhi", "mumbai"],
      questions: [{ text: "Is Trackbrand a good CRM?", kind: "discovery" }, { text: "Which CRM do startups use?", kind: "discovery" }],
      submissionId: crypto.randomUUID(),
    })
    await drain(admin)

    expect(await saveTrackingSchedule(identity, { cadence: "weekly", paused: false })).toBeNull()
    const state = await getTrackingState(identity)
    expect(state).toMatchObject({ hasReport: true, schedule: { cadence: "weekly", paused: false, lastError: null } })
    expect(await enqueueDueTrackingRuns(rpc)).toEqual({ created: 0, existing: 0, failed: 0 })

    await admin.query("update public.tracking_schedules set last_period = '2000-W01'")
    const ticks = await Promise.all(pools.slice(1).map((pool) => enqueueDueTrackingRuns(createPgRpcClient(pool))))
    const totals = ticks.reduce((sum, tick) => ({ created: sum.created + tick.created, existing: sum.existing + tick.existing, failed: sum.failed + tick.failed }))
    expect(totals.created).toBe(1)
    expect(totals.failed).toBe(0)
    const tracked = await admin.query("select id, idempotency_key from public.measurement_runs where idempotency_key like 'tracking:%'")
    expect(tracked.rows).toHaveLength(1)
    expect(tracked.rows[0].idempotency_key).toBe(`tracking:weekly:${state.schedule?.lastPeriod}`)
    expect(await enqueueDueTrackingRuns(rpc)).toEqual({ created: 0, existing: 0, failed: 0 })
    const trackedCities = await admin.query(
      "select city, count(*)::int as n from public.measurement_tasks where run_id = $1 group by city order by city", [tracked.rows[0].id],
    )
    expect(trackedCities.rows).toEqual([{ city: "delhi", n: 2 }, { city: "mumbai", n: 2 }])

    await drain(admin)
    const report = await getVisibilityReport(defaultReportFilters, identity)
    // The question naming the brand is a recognition probe (Q1), so the one discovery answer does not mention it.
    expect(report).toMatchObject({ kind: "scheduled", score: 0, scoreChange: 0 })
    expect(report?.cities?.map((city) => [city.name, city.score])).toEqual([["Delhi", 0], ["Mumbai", 0]])
  })
})
