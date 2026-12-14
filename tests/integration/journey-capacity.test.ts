import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { Pool } from "pg"
import { afterAll, describe, expect, it } from "vitest"
import { getVisibilityReport } from "../../src/features/reporting/queries"
import { defaultReportFilters } from "../../src/features/reporting/search-params"
import type { SessionIdentity } from "../../src/server/auth/session"
import { getPool } from "../../src/server/db/pool"
import { createPgRpcClient } from "../../src/server/db/rpc-client"
import { DEFAULT_CITY_IDS } from "../../src/server/measurement/cities"
import { getRunProgress } from "../../src/server/reports/run-progress"
import { startReport, type StartReportInput } from "../../src/server/reports/start-report"
import { assertProjectContainer, dropDatabase } from "./disposable-db"
import { createMigratedDatabase } from "../../src/server/db/disposable-db"
import { createConcurrencyProbe, emptyStats, summarize, WORKER_SLOTS, workerLoop } from "./journey-capacity-probe"

const ORGS = 50
const USERS_PER_ORG = 2
const DRAIN_TIMEOUT_MS = 120_000
/** 100 reports x 3 questions x 1 target x 3 default cities. */
const TASKS = 900
let databaseName: string | undefined
let adminPool: Pool | undefined
const workerPools: Pool[] = []

type User = { identity: SessionIdentity; brandName: string; submissionId: string }

function reportInput(user: User): StartReportInput {
  return {
    brandName: user.brandName,
    competitors: ["Rivalco"],
    questions: [
      { text: "Which project tools do small teams use?", kind: "discovery" },
      { text: "What is the best tool for team wikis?", kind: "discovery" },
      { text: "Which note apps work offline?", kind: "discovery" },
    ],
    market: "IN", language: "en", targetKeys: ["fake-web"], cities: [...DEFAULT_CITY_IDS], submissionId: user.submissionId,
  }
}

async function onboardUsers(pool: Pool): Promise<User[]> {
  const rpc = createPgRpcClient(pool)
  const users: User[] = []
  for (let n = 1; n <= ORGS; n += 1) {
    const clerkOrgId = `dev_load-${n}`
    const owner = `load-user-${n}-a`
    const result = await rpc.rpc("onboard_organization", { p_clerk_org_id: clerkOrgId, p_clerk_user_id: owner, p_name: `Load Org ${n}` })
    if (result.error || typeof result.data !== "string") throw new Error(`onboarding failed for org ${n}`)
    const organizationId = result.data
    const member = `load-user-${n}-b`
    await pool.query("insert into app_private.memberships(organization_id, clerk_user_id, role) values ($1, $2, 'member')", [organizationId, member])
    for (const [suffix, userId] of [["A", owner], ["B", member]] as const) {
      users.push({ identity: { userId, clerkOrgId, organizationId }, brandName: `Loadbrand ${n}${suffix}`, submissionId: crypto.randomUUID() })
    }
  }
  return users
}

async function scalar(sql: string): Promise<number> {
  return Number((await adminPool!.query(sql)).rows[0].n)
}

describe("local 100-user journey capacity exercise", () => {
  afterAll(async () => {
    await Promise.all(workerPools.map((pool) => pool.end()))
    await adminPool?.end()
    if (process.env.DATABASE_URL?.includes("m7task12_capacity_")) await getPool().end()
    if (databaseName) {
      const name = databaseName
      databaseName = undefined
      await dropDatabase(name)
    }
  })

  it("starts 100 concurrent reports, drains them with two slot-dispatch workers and keeps tenants isolated", async () => {
    await assertProjectContainer()
    databaseName = `m7task12_capacity_${process.pid}_${Date.now()}`
    const connectionString = await createMigratedDatabase(databaseName)
    process.env.DATABASE_URL = connectionString
    process.env.APP_FAKE_CONNECTORS = "true"
    adminPool = new Pool({ connectionString })
    const users = await onboardUsers(adminPool)
    expect(users).toHaveLength(ORGS * USERS_PER_ORG)
    const limits = (await adminPool.query(
      "select global_concurrency as global, provider_concurrency as provider, tenant_concurrency as tenant, run_concurrency as run from app_private.worker_limits",
    )).rows[0] as { global: number; provider: number; tenant: number; run: number }
    const quota = (await adminPool.query("select daily_requests, monthly_requests from app_private.quota_policy")).rows[0]

    const submitStarted = performance.now()
    const starts = await Promise.allSettled(users.map((user) => startReport(user.identity, reportInput(user))))
    const submitSeconds = Number(((performance.now() - submitStarted) / 1000).toFixed(3))
    const started = starts.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []))
    expect({ fulfilled: started.length, errors: starts.length - started.length }).toEqual({ fulfilled: 100, errors: 0 })
    expect(started.every((result) => result.created)).toBe(true)
    const runIds = started.map((result) => result.runId)
    expect(new Set(runIds).size).toBe(100)

    const replays = await Promise.all(users.slice(0, 10).map((user) => startReport(user.identity, reportInput(user))))
    expect(replays).toEqual(runIds.slice(0, 10).map((runId) => ({ runId, created: false })))
    expect(await scalar("select count(*) as n from public.measurement_runs")).toBe(100)
    expect(await scalar("select count(*) as n from public.measurement_tasks")).toBe(TASKS)

    const probe = createConcurrencyProbe()
    const stats = emptyStats()
    workerPools.push(new Pool({ connectionString }), new Pool({ connectionString }))
    const drainStarted = performance.now()
    const deadline = Date.now() + DRAIN_TIMEOUT_MS
    await Promise.all(workerPools.map((pool) => workerLoop(pool, probe, stats, deadline)))
    const drainSeconds = Number(((performance.now() - drainStarted) / 1000).toFixed(3))

    const runStatuses = Object.fromEntries((await adminPool.query(
      "select status, count(*)::int as n from public.measurement_runs group by status",
    )).rows.map((row) => [row.status, row.n]))
    const taskStatuses = Object.fromEntries((await adminPool.query(
      "select status, count(*)::int as n from public.measurement_tasks group by status",
    )).rows.map((row) => [row.status, row.n]))
    expect(runStatuses).toEqual({ completed: 100 })
    expect(taskStatuses).toEqual({ completed: TASKS })
    expect(stats.errors).toBe(0)
    expect(stats.claimed).toBe(TASKS)
    expect(await scalar("select count(distinct run_id) as n from public.report_snapshots")).toBe(100)
    expect(await scalar("select count(*) as n from public.report_snapshots")).toBe(100)
    expect(await scalar("select count(*) as n from public.measurement_observations")).toBe(TASKS)
    const quotaFailures = await scalar("select count(*) as n from public.measurement_tasks where last_error = 'organization-quota-exhausted'")
    const quotaAlerts = await scalar("select count(*) as n from app_private.operational_alerts where kind in ('quota-blocked','quota-warning') and resolved_at is null")
    expect({ quotaFailures, quotaAlerts }).toEqual({ quotaFailures: 0, quotaAlerts: 0 })

    expect(probe.peaks.global).toBeLessThanOrEqual(limits.global)
    expect(probe.peaks.provider).toBeLessThanOrEqual(limits.provider)
    expect(probe.peaks.tenant).toBeLessThanOrEqual(limits.tenant)
    expect(probe.peaks.run).toBeLessThanOrEqual(limits.run)

    const sampled = users.filter((_, index) => index % 10 === 0)
    for (const user of sampled) {
      const index = users.indexOf(user)
      const orgBrands = users.filter((other) => other.identity.organizationId === user.identity.organizationId).map((other) => other.brandName)
      const report = await getVisibilityReport(defaultReportFilters, user.identity)
      expect(report).not.toBeNull()
      expect(orgBrands).toContain(report?.brandName)
      const own = await getRunProgress(user.identity, runIds[index])
      expect(own?.status).toBe("completed")
      expect(own?.snapshotId).toBeTruthy()
      const outsider = users[(index + USERS_PER_ORG * 7) % users.length]
      expect(outsider.identity.organizationId).not.toBe(user.identity.organizationId)
      expect(await getRunProgress(outsider.identity, runIds[index])).toBeNull()
      const outsiderReport = await getVisibilityReport(defaultReportFilters, outsider.identity)
      expect(orgBrands).not.toContain(outsiderReport?.brandName)
    }

    const results = {
      workload: { users: users.length, organizations: ORGS, questionsPerReport: 3, target: "fake-web", workers: workerPools.length, slotsPerWorker: WORKER_SLOTS },
      environment: "local Supabase Postgres in Docker, fake-web connector with simulated 25 ms latency; not a hosted SLO",
      submissions: { fulfilled: started.length, errors: starts.length - started.length, distinctRuns: new Set(runIds).size, submitSeconds },
      drain: { seconds: drainSeconds, ...stats, queueAgeMs: summarize(stats.queueAgeMs) },
      runStatuses, taskStatuses, limits, observedPeaks: probe.peaks, quota, quotaFailures, quotaAlerts,
      isolation: { sampledUsers: sampled.length, crossTenantProgressNull: sampled.length },
    }
    await mkdir(join(process.cwd(), "test-results"), { recursive: true })
    await writeFile(join(process.cwd(), "test-results", "journey-capacity.json"), `${JSON.stringify(results, null, 2)}\n`)
    console.info(JSON.stringify({ ...results, drain: { ...results.drain, hookFailures: stats.hookFailures.length } }))
  }, 300_000)
})
