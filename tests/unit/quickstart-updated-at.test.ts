import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { Pool } from "pg"
import { describe, expect, it } from "vitest"

import { readLatestQuickstartRun } from "@/server/measurement/quickstart/read-results"

const schemaSql = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../src/server/measurement/quickstart/schema.sql"), "utf8")
const databaseUrl = process.env.DATABASE_URL

describe("quickstart run order", () => {
  it("upgrades an existing local database with updated_at", () => {
    expect(schemaSql).toContain("add column if not exists updated_at")
    expect(schemaSql).toContain("set updated_at = created_at where updated_at is null")
  })

  it.skipIf(!databaseUrl)("shows a resumed older run after a newer run", async () => {
    const pool = new Pool({ connectionString: databaseUrl })
    const older = `resume-old-${Date.now()}`
    const newer = `resume-new-${Date.now()}`
    try {
      await pool.query(schemaSql)
      await pool.query(
        `insert into quickstart_runs (id, name, status, dry_run, estimate_usd, spent_usd, created_at, updated_at)
         values ($1, 'older', 'completed', true, 0, 0, now() - interval '2 hours', now() - interval '2 hours'),
                ($2, 'newer', 'completed', true, 0, 0, now() - interval '1 hour', now() - interval '1 hour')`,
        [older, newer],
      )
      await pool.query("update quickstart_runs set status = 'completed', updated_at = now() + interval '1 day' where id = $1", [older])
      const latest = await readLatestQuickstartRun(databaseUrl!)
      expect(latest?.runId).toBe(older)
      expect(latest?.name).toBe("older")
    } finally {
      await pool.query("delete from quickstart_results where run_id = any($1::text[])", [[older, newer]]).catch(() => undefined)
      await pool.query("delete from quickstart_runs where id = any($1::text[])", [[older, newer]]).catch(() => undefined)
      await pool.end()
    }
  })
})
