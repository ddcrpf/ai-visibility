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
  runningRunId?(): Promise<string | null>
  loadRun?(runId: string): Promise<{ spentUsd: number; results: RunReport["results"] }>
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
      const client = await pool.connect()
      try {
        await client.query("begin")
        await client.query(
          `insert into quickstart_runs (id, name, status, dry_run, estimate_usd, spent_usd, spend_cap_usd, brand_id, brand_name, updated_at)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())
           on conflict (id) do update set status = excluded.status, spent_usd = excluded.spent_usd, brand_id = excluded.brand_id, brand_name = excluded.brand_name, updated_at = now()`,
          [report.runId, report.name, report.status, report.dryRun, report.estimate.worstCaseUsd, report.spentUsd, report.spendCapUsd, report.brandId ?? null, report.brandName ?? null],
        )
        await client.query("delete from quickstart_results where run_id = $1", [report.runId])
        for (const row of report.results) {
          await client.query(
            `insert into quickstart_results
               (run_id, collector_id, location_support, city, task_key, repetition, question, answer_text, cost_usd, labels, error)
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11)`,
            [report.runId, row.collectorId, row.locationSupport, row.city ?? null, row.taskKey ?? null, row.repetition ?? null, row.question, row.answerText, row.costUsd, row.labels ? JSON.stringify(row.labels) : null, row.error],
          )
        }
        await client.query("commit")
      } catch (error) {
        await client.query("rollback")
        throw error
      } finally {
        client.release()
      }
    },
    async close() { await pool.end() },
    async runningRunId() {
      const { rows } = await pool.query("select id from quickstart_runs where status = 'running' order by created_at desc limit 1")
      return typeof rows[0]?.id === "string" ? rows[0].id as string : null
    },
    async loadRun(runId: string) {
      const run = await pool.query("select spent_usd from quickstart_runs where id = $1", [runId])
      const results = await pool.query(
        "select collector_id, location_support, city, task_key, repetition, question, answer_text, cost_usd, labels, error from quickstart_results where run_id = $1 order by id",
        [runId],
      )
      return {
        spentUsd: Number(run.rows[0]?.spent_usd ?? 0),
        results: results.rows.map((row) => ({
          collectorId: String(row.collector_id),
          locationSupport: row.location_support,
          city: row.city ?? undefined,
          taskKey: String(row.task_key ?? ""),
          repetition: Number(row.repetition ?? 1),
          question: String(row.question),
          answerText: row.answer_text,
          costUsd: Number(row.cost_usd ?? 0),
          labels: row.labels,
          error: row.error,
        })),
      }
    },
  }
}
