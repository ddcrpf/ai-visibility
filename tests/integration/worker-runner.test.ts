import { Pool } from "pg"
import { afterAll, describe, expect, it } from "vitest"
import { createPgRpcClient } from "../../src/server/db/rpc-client"
import { createMeasurementPlan } from "../../src/server/measurement/planner"
import { createMeasurementRun } from "../../src/server/measurement/run-command"
import { connectorFor, TARGET_REGISTRY } from "../../src/server/measurement/targets"
import { resolveLeasedTask } from "../../src/server/measurement/worker/resolve-task"
import { runWorkerTick } from "../../src/server/measurement/worker/runner"
import { assertProjectContainer, createDisposableDatabase, dropDatabase, org, studyVersion } from "./disposable-db"

const env = { APP_FAKE_CONNECTORS: "true", NODE_ENV: "development" }
let databaseName: string | undefined
let pool: Pool | undefined

describe("local worker runner against Postgres", () => {
  afterAll(async () => {
    await pool?.end()
    if (databaseName) {
      const name = databaseName
      databaseName = undefined
      await dropDatabase(name)
    }
  })

  it("drives a two-task fake-web run to completion with durable evidence", async () => {
    await assertProjectContainer()

    databaseName = `m3task1_worker_${process.pid}_${Date.now()}`
    pool = new Pool({ connectionString: await createDisposableDatabase(databaseName) })
    const rpc = createPgRpcClient(pool)

    const plan = createMeasurementPlan({
      runId: "candidate-run", organizationId: org, studyVersionId: studyVersion, market: "US", language: "en",
      targetSelection: ["fake-web"], repetitions: 1, maxTasks: 10,
      questions: [{ id: "q1", text: "Best CRM for startups?" }, { id: "q2", text: "Best invoicing tool?" }],
    }, TARGET_REGISTRY(env))
    const created = await createMeasurementRun(rpc, {
      actorId: "user-a", organizationId: org, studyVersionId: studyVersion, idempotencyKey: "worker-runner-1",
      policy: { version: "measurement-limits-v1", maxTasks: 10, maxQuestions: 5, maxRepetitions: 3 },
    }, plan)

    const status = async () => (await pool!.query("select status from public.measurement_runs where id=$1", [created.runId])).rows[0].status as string
    const terminalRuns: string[] = []
    for (let tick = 0; tick < 10 && !["completed", "partial", "failed", "cancelled"].includes(await status()); tick += 1) {
      await runWorkerTick({
        rpc, enabled: true,
        resolve: (task) => resolveLeasedTask(pool!, task),
        connectors: (key) => connectorFor(key, env),
        query: (sql, params) => pool!.query(sql, params),
        afterRunTerminal: async (runId) => { terminalRuns.push(runId) },
      })
    }

    expect(await status()).toBe("completed")
    expect(terminalRuns).toEqual([created.runId])
    const counts = await pool.query(`
      select (select count(*) from public.measurement_observations o join public.measurement_tasks t on t.id=o.task_id where t.run_id=$1)::int as observations,
             (select count(*) from public.measurement_task_attempts a join public.measurement_tasks t on t.id=a.task_id
               where t.run_id=$1 and a.usage->>'requests'='1')::int as attempts`, [created.runId])
    expect(counts.rows[0]).toEqual({ observations: 2, attempts: 2 })
  })
})
