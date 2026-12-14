import { Pool } from "pg"
import { afterAll, describe, expect, it } from "vitest"
import { createPgRpcClient } from "../../src/server/db/rpc-client"
import type { MeasurementTarget } from "../../src/server/measurement/contracts"
import { createMeasurementPlan } from "../../src/server/measurement/planner"
import { createMeasurementRun } from "../../src/server/measurement/run-command"
import { connectorFor, TARGET_REGISTRY } from "../../src/server/measurement/targets"
import { runWorkerSlots } from "../../src/server/measurement/worker/slots"
import { resolveLeasedTask } from "../../src/server/measurement/worker/resolve-task"
import { createConcurrencyProbe } from "./journey-capacity-probe"
import { assertProjectContainer, createDisposableDatabase, dropDatabase, psql } from "./disposable-db"

const env = { APP_FAKE_CONNECTORS: "true", NODE_ENV: "development" }
const ORGS = 12
const LATENCY_MS = 300
let databaseName: string | undefined
let pool: Pool | undefined

/** Two fake providers built from the fake-web target, so both default provider caps (8 + 8) can bind at once. */
function twoProviderRegistry(): MeasurementTarget[] {
  const fake = TARGET_REGISTRY(env).find((target) => target.key === "fake-web")!
  return ["fake-openai", "fake-anthropic"].map((key) => ({ ...fake, key, connectorId: key }))
}

function orgId(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`
}

async function seedOrganizations(name: string): Promise<void> {
  const rows = Array.from({ length: ORGS }, (_, index) => index + 1)
  await psql(rows.map((n) => `
    insert into public.organizations(id,clerk_organization_id,name) values ('${orgId(n)}','clerk-slots-${n}','Slots ${n}');
    insert into app_private.memberships(organization_id,clerk_user_id,role) values ('${orgId(n)}','user-${n}','owner');
    insert into public.brands(id,organization_id,name) values ('${orgId(n + 100)}','${orgId(n)}','Brand ${n}');
    insert into public.studies(id,organization_id,brand_id,name) values ('${orgId(n + 200)}','${orgId(n)}','${orgId(n + 100)}','Study ${n}');
    insert into public.study_versions(id,organization_id,study_id,panel_version,method_version,definition)
      values ('${orgId(n + 300)}','${orgId(n)}','${orgId(n + 200)}','1','1','{}');`).join("\n"), name)
}

async function startRun(n: number, registry: MeasurementTarget[]): Promise<void> {
  const plan = createMeasurementPlan({
    runId: `slots-${n}`, organizationId: orgId(n), studyVersionId: orgId(n + 300), market: "US", language: "en",
    targetSelection: ["fake-openai", "fake-anthropic"], repetitions: 1, maxTasks: 6,
    questions: [{ id: "q1", text: "Best CRM?" }, { id: "q2", text: "Best wiki?" }, { id: "q3", text: "Best notes app?" }],
  }, registry)
  await createMeasurementRun(createPgRpcClient(pool!), {
    actorId: `user-${n}`, organizationId: orgId(n), studyVersionId: orgId(n + 300), idempotencyKey: `slots-${n}`,
    policy: { version: "measurement-limits-v1", maxTasks: 6, maxQuestions: 3, maxRepetitions: 1 },
  }, plan)
}

describe("slot-dispatch worker against Postgres with the default caps", () => {
  afterAll(async () => {
    await pool?.end()
    if (databaseName) {
      const name = databaseName
      databaseName = undefined
      await dropDatabase(name)
    }
  })

  it("keeps 16 provider calls in flight, 8 per provider, across two providers", async () => {
    await assertProjectContainer()
    databaseName = `m7task13_slots_${process.pid}_${Date.now()}`
    pool = new Pool({ connectionString: await createDisposableDatabase(databaseName), max: 10 })
    await seedOrganizations(databaseName)
    const registry = twoProviderRegistry()
    for (let n = 1; n <= ORGS; n += 1) await startRun(n, registry)

    const probe = createConcurrencyProbe(LATENCY_MS)
    const rpc = createPgRpcClient(pool)
    let settled = 0
    let errors = 0
    await runWorkerSlots({
      rpc, enabled: true,
      resolve: (task) => resolveLeasedTask(pool!, task),
      connectors: (key) => {
        const connector = registry.some((target) => target.key === key) ? connectorFor("fake-web", env) : null
        return connector ? probe.wrap(connector) : null
      },
      query: (sql, params) => pool!.query(sql, params),
    }, {
      slots: 16, idleMs: 50,
      shouldStop: () => settled >= ORGS * 6 || errors > 0,
      onSettled: () => { settled += 1 },
      onError: () => { errors += 1 },
    })

    const statuses = (await pool.query("select status, count(*)::int as n from public.measurement_tasks group by status")).rows
    expect(errors).toBe(0)
    expect(statuses).toEqual([{ status: "completed", n: ORGS * 6 }])
    // One run per organization, so the run cap (2) also bounds each tenant.
    expect(probe.peaks).toEqual({ global: 16, provider: 8, tenant: 2, run: 2 })
  })
})
