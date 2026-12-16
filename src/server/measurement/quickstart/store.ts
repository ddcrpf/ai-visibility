import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { Pool } from "pg"

import { poolConfigFor } from "../../db/pool"
import type { RunReport } from "./run"

const schemaSql = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "schema.sql"), "utf8")

export interface RunStore {
  save(report: RunReport): Promise<void>
  close(): Promise<void>
}

export function memoryStore(): RunStore & { reports: RunReport[] } {
  const reports: RunReport[] = []
  return {
    reports,
    async save(report) { reports.push(report) },
    async close() { /* nothing to close */ },
  }
}

export async function postgresStore(connectionString: string): Promise<RunStore> {
  const pool = new Pool(poolConfigFor(connectionString))
  await pool.query(schemaSql)
  return {
    async save(report) {
      await pool.query(
        `insert into quickstart_runs (id, name, status, dry_run, estimate_usd, spent_usd, spend_cap_usd)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [report.runId, report.name, report.status, report.dryRun, report.estimate.worstCaseUsd, report.spentUsd, report.spendCapUsd],
      )
      for (const row of report.results) {
        await pool.query(
          `insert into quickstart_results
             (run_id, collector_id, location_support, city, question, answer_text, cost_usd, labels, error)
           values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)`,
          [report.runId, row.collectorId, row.locationSupport, row.city ?? null, row.question, row.answerText, row.costUsd, row.labels ? JSON.stringify(row.labels) : null, row.error],
        )
      }
    },
    async close() { await pool.end() },
  }
}
