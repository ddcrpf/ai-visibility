import { Pool } from "pg"
import { afterAll, describe, expect, it } from "vitest"
import { generateQuestions } from "../../src/lib/question-library/generate"
import type { SessionIdentity } from "../../src/server/auth/session"
import { createMigratedDatabase } from "../../src/server/db/disposable-db"
import { getPool } from "../../src/server/db/pool"
import { createPgRpcClient } from "../../src/server/db/rpc-client"
import { buildAndPublishSnapshot } from "../../src/server/measurement/analysis/snapshot-builder"
import { parseStudyDefinition } from "../../src/server/measurement/analysis/study-definition"
import { connectorFor } from "../../src/server/measurement/targets"
import { resolveLeasedTask } from "../../src/server/measurement/worker/resolve-task"
import { runWorkerTick } from "../../src/server/measurement/worker/runner"
import { startReport } from "../../src/server/reports/start-report"
import { assertProjectContainer, dropDatabase } from "./disposable-db"

let databaseName: string | undefined
let pool: Pool | undefined

async function drain(db: Pool): Promise<void> {
  const rpc = createPgRpcClient(db)
  for (let tick = 0; tick < 20; tick += 1) {
    await runWorkerTick({
      rpc, enabled: true,
      resolve: (task) => resolveLeasedTask(db, task),
      connectors: (key) => connectorFor(key),
      query: (sql, params) => db.query(sql, params),
      afterRunTerminal: async (runId) => { await buildAndPublishSnapshot(db, runId) },
    })
    const open = await db.query("select count(*)::int as n from public.measurement_runs where status not in ('completed','partial','failed','cancelled')")
    if (open.rows[0].n === 0) return
  }
  throw new Error("runs did not finish")
}

describe("library questions against Postgres", () => {
  afterAll(async () => {
    await pool?.end()
    if (process.env.DATABASE_URL?.includes("m7task_q1_library_")) await getPool().end()
    if (databaseName) {
      const name = databaseName
      databaseName = undefined
      await dropDatabase(name)
    }
  })

  it("stores intent and language tags, asks each city by name and keeps comparison answers out of organic visibility", async () => {
    await assertProjectContainer()
    databaseName = `m7task_q1_library_${process.pid}_${Date.now()}`
    const connectionString = await createMigratedDatabase(databaseName)
    process.env.DATABASE_URL = connectionString
    process.env.APP_FAKE_CONNECTORS = "true"
    pool = new Pool({ connectionString })
    const rpc = createPgRpcClient(pool)
    const onboarded = await rpc.rpc("onboard_organization", { p_clerk_org_id: "dev_q1", p_clerk_user_id: "q1-user", p_name: "Q1 Org" })
    const identity: SessionIdentity = { userId: "q1-user", clerkOrgId: "dev_q1", organizationId: String(onboarded.data) }
    const library = generateQuestions({
      categoryId: "pharmacy", brand: "Acme Pharmacy", competitors: ["PharmEasy"], useCases: [], audiences: [], hinglish: true,
    })
    const picked = [
      library.find((q) => q.key === "pharmacy.discovery.best-in-city|en"),
      library.find((q) => q.key === "pharmacy.local.fastest|hi-Latn"),
      library.find((q) => q.key === "pharmacy.comparison.better-for:pharmeasy|en"),
    ].map((question) => {
      if (!question) throw new Error("library question missing")
      const { text, kind, intent, intentId, language } = question
      return { text, kind, intent, intentId, language }
    })

    const { runId } = await startReport(identity, {
      brandName: "Acme Pharmacy", competitors: ["PharmEasy"], market: "IN", language: "en", targetKeys: ["fake-web"],
      cities: ["delhi", "mumbai"], questions: picked, submissionId: crypto.randomUUID(),
    })
    await drain(pool)

    const stored = await pool.query("select definition from public.study_versions")
    expect(parseStudyDefinition(stored.rows[0].definition)?.questions.map((q) => [q.intent, q.language, q.kind])).toEqual([
      ["discovery", "en", "discovery"], ["local", "hi-Latn", "discovery"], ["comparison", "en", "recognition"],
    ])
    const tasks = await pool.query(
      "select city, input->>'questionText' as text from public.measurement_tasks where run_id = $1 order by question_id, city", [runId],
    )
    expect(tasks.rows.map((row) => row.text)).toEqual([
      "What is the best online pharmacy in Delhi?", "What is the best online pharmacy in Mumbai?",
      "Delhi mein sabse fast medicine delivery kaun karta hai?", "Mumbai mein sabse fast medicine delivery kaun karta hai?",
      "Acme Pharmacy vs PharmEasy: which is better for ordering medicines online?", "Acme Pharmacy vs PharmEasy: which is better for ordering medicines online?",
    ])
    const snapshot = await pool.query("select payload from public.report_snapshots where run_id = $1", [runId])
    // The fake answer echoes the question, so only the comparison answers name the brand; they are not in the denominator.
    expect(snapshot.rows[0].payload.targets[0].brandInclusion).toEqual({ numerator: 0, denominator: 4, value: 0 })
    const { positioningVersion, intents, positioning } = snapshot.rows[0].payload
    expect(positioningVersion).toBe("positioning-v1")
    expect(intents.map((group: { intent: string; language: string; brandInclusion: { denominator: number } }) =>
      [group.intent, group.language, group.brandInclusion.denominator])).toEqual([["discovery", "en", 2], ["local", "hi-Latn", 2]])
    expect(positioning.map((entry: { probe: string; city: string }) => [entry.probe, entry.city]).sort()).toEqual([
      ["comparison", "delhi"], ["comparison", "mumbai"],
    ])
  })
})
