import { Pool } from "pg"
import { afterAll, describe, expect, it } from "vitest"
import { createPgRpcClient } from "../../src/server/db/rpc-client"
import { buildAndPublishSnapshot, publishMissingSnapshots } from "../../src/server/measurement/analysis/snapshot-builder"
import { createMeasurementPlan } from "../../src/server/measurement/planner"
import { createMeasurementRun } from "../../src/server/measurement/run-command"
import { connectorFor, TARGET_REGISTRY } from "../../src/server/measurement/targets"
import { resolveLeasedTask } from "../../src/server/measurement/worker/resolve-task"
import { runWorkerTick } from "../../src/server/measurement/worker/runner"
import { assertProjectContainer, createDisposableDatabase, dropDatabase, org, studyVersion } from "./disposable-db"

const env = { APP_FAKE_CONNECTORS: "true", NODE_ENV: "development" }
const questions = [{ id: "q1", text: "Best CRM for startups?" }, { id: "q2", text: "Best invoicing tool?" }]
const definition = {
  brand: { id: "brand-acme", name: "Acme", aliases: ["CRM"] },
  competitors: [{ id: "comp-globex", name: "Globex", aliases: ["invoicing"] }],
  questions: questions.map((q) => ({ ...q, intentId: q.id, kind: "discovery" })),
  market: "US",
  language: "en",
  repetitions: 1,
  targetKeys: ["fake-web"],
}
const clock = () => new Date("2026-11-01T00:00:00.000Z")
let databaseName: string | undefined
let pool: Pool | undefined

const unparseableVersion = "77777777-7777-4777-8777-777777777777"

async function startRun(rpc: ReturnType<typeof createPgRpcClient>, idempotencyKey: string, versionId = studyVersion): Promise<string> {
  const plan = createMeasurementPlan({
    runId: idempotencyKey, organizationId: org, studyVersionId: versionId, market: "US", language: "en",
    targetSelection: ["fake-web"], repetitions: 1, maxTasks: 10, questions,
  }, TARGET_REGISTRY(env))
  const created = await createMeasurementRun(rpc, {
    actorId: "user-a", organizationId: org, studyVersionId: versionId, idempotencyKey,
    policy: { version: "measurement-limits-v1", maxTasks: 10, maxQuestions: 5, maxRepetitions: 3 },
  }, plan)
  return created.runId
}

async function driveToTerminal(rpc: ReturnType<typeof createPgRpcClient>, runId: string, afterRunTerminal?: (id: string) => Promise<void>) {
  const status = async () => (await pool!.query("select status from public.measurement_runs where id=$1", [runId])).rows[0].status as string
  for (let tick = 0; tick < 20 && !["completed", "partial", "failed", "cancelled"].includes(await status()); tick += 1) {
    await runWorkerTick({
      rpc, enabled: true,
      resolve: (task) => resolveLeasedTask(pool!, task),
      connectors: (key) => connectorFor(key, env),
      query: (sql, params) => pool!.query(sql, params),
      afterRunTerminal,
    })
  }
  return status()
}

describe("report snapshot builder against Postgres", () => {
  afterAll(async () => {
    await pool?.end()
    if (databaseName) {
      const name = databaseName
      databaseName = undefined
      await dropDatabase(name)
    }
  })

  it("publishes one immutable API-backed snapshot per finished run, including runs closed outside a claim", async () => {
    await assertProjectContainer()
    databaseName = `m3task7_snapshot_${process.pid}_${Date.now()}`
    pool = new Pool({ connectionString: await createDisposableDatabase(databaseName, definition) })
    const rpc = createPgRpcClient(pool)

    const published: Array<string | null> = []
    const runId = await startRun(rpc, "snapshot-hooked")
    expect(await driveToTerminal(rpc, runId, async (id) => { published.push(await buildAndPublishSnapshot(pool!, id, clock)) })).toBe("completed")
    expect(published).toHaveLength(1)

    const { rows } = await pool.query("select id, run_id, scoring_version, comparability_key, payload from public.report_snapshots")
    expect(rows).toHaveLength(1)
    const [snapshot] = rows
    expect(snapshot.id).toBe(published[0])
    expect(snapshot.scoring_version).toBe("scoring-v1")
    expect(snapshot.comparability_key).toMatch(/^[a-f0-9]{64}$/)
    expect(snapshot.payload.label).toBe("API-backed estimate")
    expect(snapshot.payload.runStatus).toBe("completed")
    expect(snapshot.payload.comparabilityKey).toBe(snapshot.comparability_key)
    expect(snapshot.payload.generatedAt).toBe("2026-11-01T00:00:00.000Z")
    expect(snapshot.payload.targets[0]).toMatchObject({ targetKey: "fake-web", status: "published", planned: 2, observed: 2, failed: 0 })
    expect(snapshot.payload.targets[0].brandInclusion).toEqual({ numerator: 1, denominator: 2, value: 0.5 })
    expect(snapshot.payload.targets[0].topDomains).toEqual([{ domain: "example.com", count: 2 }])
    expect(snapshot.payload.overall.includedTargets).toEqual(["fake-web"])
    expect(JSON.stringify(snapshot.payload)).not.toMatch(/Fake answer|Example/)
    const pointer = await pool.query("select latest_snapshot_id from public.study_report_pointers")
    expect(pointer.rows).toEqual([{ latest_snapshot_id: snapshot.id }])
    const baseline = await pool.query("select comparability_key, snapshot_id from public.study_report_baselines")
    expect(baseline.rows).toEqual([{ comparability_key: snapshot.comparability_key, snapshot_id: snapshot.id }])

    expect(await buildAndPublishSnapshot(pool, runId)).toBe(snapshot.id)

    const unhooked = await startRun(rpc, "snapshot-swept")
    expect(await driveToTerminal(rpc, unhooked)).toBe("completed")
    expect(await publishMissingSnapshots(pool)).toEqual({ published: 1, failed: 0, failures: [] })
    expect(await publishMissingSnapshots(pool)).toEqual({ published: 0, failed: 0, failures: [] })
    const latest = await pool.query(`
      select s.run_id from public.study_report_pointers p join public.report_snapshots s on s.id = p.latest_snapshot_id`)
    expect(latest.rows).toEqual([{ run_id: unhooked }])
  })

  it("labels discovery answers once, stores the labels and reports the recommended rate beside the named rate", async () => {
    const rpc = createPgRpcClient(pool!)
    const runId = await startRun(rpc, "snapshot-labelled")
    expect(await driveToTerminal(rpc, runId)).toBe("completed")
    const calls: string[] = []
    const judge = async (question: string) => {
      calls.push(question)
      if (question.includes("invoicing")) throw new Error("judge unavailable")
      return {
        labelsVersion: "labels-v2" as const, model: "fake-judge", answerType: "answer" as const, othersRecommended: [],
        entities: [
          { id: "brand-acme", named: true, recommended: "no" as const, topPick: false, warning: true, paid: false, evidence: "" },
          { id: "comp-globex", named: false, recommended: "yes" as const, topPick: false, warning: false, paid: false, evidence: "" },
        ],
      }
    }
    const snapshotId = await buildAndPublishSnapshot(pool!, runId, clock, judge)
    expect(calls).toHaveLength(2)
    const labels = await pool!.query("select labels_version, model from public.measurement_answer_labels")
    expect(labels.rows).toEqual([{ labels_version: "labels-v2", model: "fake-judge" }])
    const { payload } = (await pool!.query("select payload from public.report_snapshots where id=$1", [snapshotId])).rows[0]
    expect(payload.labelsVersion).toBe("labels-v2")
    expect(payload.targets[0].brandInclusion).toEqual({ numerator: 1, denominator: 2, value: 0.5 })
    expect(payload.targets[0].brandRecommended).toEqual({ numerator: 0, denominator: 1, value: 0 })
    expect(payload.targets[0].competitorRecommended["comp-globex"]).toEqual({ numerator: 1, denominator: 1, value: 1 })
    expect(payload.overall.brandRecommended).toEqual({ numerator: 0, denominator: 1, value: 0 })
  })

  it("attempts an unscorable run once and still publishes an older good run behind more than limit of them", async () => {
    const rpc = createPgRpcClient(pool!)
    await pool!.query(`insert into public.study_versions(id,organization_id,study_id,panel_version,method_version,definition)
      values ($1,$2,'33333333-3333-4333-8333-333333333333','1','2','{"brand":{"name":""}}')`, [unparseableVersion, org])
    const good = await startRun(rpc, "starved-good")
    const bad = []
    for (const key of ["bad-1", "bad-2", "bad-3"]) bad.push(await startRun(rpc, key, unparseableVersion))
    for (const runId of [good, ...bad]) expect(await driveToTerminal(rpc, runId)).toBe("completed")

    const first = await publishMissingSnapshots(pool!, 2)
    expect(first).toEqual({ published: 0, failed: 2, failures: [
      { runId: bad[2], reason: "unparseable-definition" }, { runId: bad[1], reason: "unparseable-definition" },
    ] })
    const second = await publishMissingSnapshots(pool!, 2)
    expect(second).toEqual({ published: 1, failed: 1, failures: [{ runId: bad[0], reason: "unparseable-definition" }] })
    expect(await publishMissingSnapshots(pool!, 2)).toEqual({ published: 0, failed: 0, failures: [] })

    const failures = await pool!.query("select run_id, reason from app_private.report_snapshot_failures order by run_id")
    expect(failures.rows).toEqual([...bad].sort().map((run_id) => ({ run_id, reason: "unparseable-definition" })))
    const snapshot = await pool!.query("select count(*)::int as n from public.report_snapshots where run_id=$1", [good])
    expect(snapshot.rows[0].n).toBe(1)
  })
})
