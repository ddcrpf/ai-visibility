import { Pool } from "pg"
import { afterAll, describe, expect, it } from "vitest"

import { readLatestQuickstartRun } from "../../src/server/measurement/quickstart/read-results"
import { postgresStore } from "../../src/server/measurement/quickstart/store"
import type { RunReport } from "../../src/server/measurement/quickstart/run"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const schemaSql = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../src/server/measurement/quickstart/schema.sql"), "utf8")

/** The quickstart tables as they are on main, before brand columns and updated_at. */
const mainSchemaSql = `
create table if not exists quickstart_runs (
  id text primary key,
  name text not null,
  status text not null,
  dry_run boolean not null,
  estimate_usd numeric not null,
  spent_usd numeric not null,
  spend_cap_usd numeric,
  created_at timestamptz not null default now()
);
create table if not exists quickstart_results (
  id bigserial primary key,
  run_id text not null references quickstart_runs (id),
  collector_id text not null,
  location_support text not null,
  city text,
  task_key text,
  repetition integer,
  question text not null,
  answer_text text,
  cost_usd numeric,
  labels jsonb,
  error text
);
alter table quickstart_results add column if not exists task_key text;
alter table quickstart_results add column if not exists repetition integer;
`

const created: string[] = []
let admin: Pool | undefined

function localDatabaseUrl(): string {
  const databaseUrl = process.env.DATABASE_URL
  if (!databaseUrl) throw new Error("DATABASE_URL is required for the quickstart database test")
  const host = new URL(databaseUrl).hostname.replace(/^\[|\]$/g, "").toLowerCase()
  if (host !== "localhost" && host !== "127.0.0.1" && host !== "::1") {
    throw new Error("Refusing to run the quickstart database test unless the host is localhost, 127.0.0.1 or ::1")
  }
  return databaseUrl
}

function databaseUrlFor(name: string): string {
  const url = new URL(localDatabaseUrl())
  url.pathname = `/${name}`
  return url.toString()
}

async function createTemporaryDatabase(): Promise<string> {
  const name = `qs_upd_${process.pid}_${Date.now()}_${created.length}`
  admin ??= new Pool({ connectionString: localDatabaseUrl() })
  await admin.query(`create database ${name}`)
  created.push(name)
  return databaseUrlFor(name)
}

function report(runId: string, name: string): RunReport {
  return {
    runId,
    name,
    status: "completed",
    dryRun: true,
    estimate: { lines: [], judgeCalls: 0, judgeWorstCaseUsdEach: 0, judgeWorstCaseUsd: 0, worstCaseUsd: 0, capUsd: null },
    spentUsd: 0,
    spendCapUsd: null,
    results: [],
    brandId: "northstar",
    brandName: "Northstar",
  }
}

afterAll(async () => {
  if (!admin) return
  for (const name of created) {
    await admin.query(`drop database if exists ${name} with (force)`)
  }
  await admin.end()
})

describe("quickstart updated_at", () => {
  it("refuses a database host that is not local", () => {
    const original = process.env.DATABASE_URL
    process.env.DATABASE_URL = "postgresql://answerledger:answerledger@db.example.com:5432/answerledger"
    try {
      expect(() => localDatabaseUrl()).toThrow(/localhost, 127\.0\.0\.1 or ::1/)
    } finally {
      process.env.DATABASE_URL = original
    }
  })

  it("shows a run saved again after a newer run", async () => {
    const connectionString = await createTemporaryDatabase()
    const store = await postgresStore(connectionString)
    try {
      await store.save(report("run-a", "Run A"))
      await store.save(report("run-b", "Run B"))
      await store.save(report("run-a", "Run A"))
      const latest = await readLatestQuickstartRun(connectionString)
      expect(latest?.runId).toBe("run-a")
      expect(latest?.name).toBe("Run A")
    } finally {
      await store.close()
    }
  })

  it("upgrades a main schema row and keeps updated_at equal to created_at", async () => {
    const connectionString = await createTemporaryDatabase()
    const pool = new Pool({ connectionString })
    try {
      await pool.query(mainSchemaSql)
      await pool.query(
        `insert into quickstart_runs (id, name, status, dry_run, estimate_usd, spent_usd)
         values ('legacy-run', 'Legacy run', 'completed', true, 0, 0)`,
      )
      await pool.query(schemaSql)
      await pool.query(schemaSql)
      const row = await pool.query("select id, name, created_at, updated_at from quickstart_runs where id = 'legacy-run'")
      expect(row.rows).toHaveLength(1)
      expect(row.rows[0].name).toBe("Legacy run")
      expect(new Date(row.rows[0].updated_at).toISOString()).toBe(new Date(row.rows[0].created_at).toISOString())
    } finally {
      await pool.end()
    }
  })
})
