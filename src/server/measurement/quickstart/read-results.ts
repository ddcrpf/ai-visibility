import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { Pool } from "pg"

import { poolConfigFor } from "../../db/pool"
import { strictOutcome, type AnswerLabels } from "../analysis/recommendation-judge"

const schemaSql = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "schema.sql"), "utf8")

export type QuickstartAnswer = {
  collectorId: string
  city: string | null
  question: string
  answerText: string | null
  costUsd: number
  error: string | null
  labels: AnswerLabels | null
  named: boolean | null
  recommended: "yes" | "no" | "unclear" | null
}

export type QuickstartRunView = {
  runId: string
  name: string
  status: string
  dryRun: boolean
  spentUsd: number
  estimateUsd: number
  brandId: string | null
  brandName: string | null
  createdAt: string
  answers: QuickstartAnswer[]
}

function asLabels(value: unknown): AnswerLabels | null {
  if (!value || typeof value !== "object") return null
  return value as AnswerLabels
}

function brandFlags(labels: AnswerLabels | null, brandId: string | null): { named: boolean | null; recommended: QuickstartAnswer["recommended"] } {
  if (!labels || !brandId) return { named: null, recommended: null }
  const entity = labels.entities.find((item) => item.id === brandId)
  if (!entity) return { named: null, recommended: null }
  return { named: entity.named, recommended: strictOutcome(entity) }
}

/** Finite timeouts for the local results page only. The shared application pool is unchanged. */
export const QUICKSTART_READ_TIMEOUT_MS = 5_000

export function quickstartReadPoolConfig(connectionString: string) {
  return {
    ...poolConfigFor(connectionString),
    connectionTimeoutMillis: QUICKSTART_READ_TIMEOUT_MS,
    query_timeout: QUICKSTART_READ_TIMEOUT_MS,
  }
}

export async function readLatestQuickstartRun(connectionString: string): Promise<QuickstartRunView | null> {
  const pool = new Pool(quickstartReadPoolConfig(connectionString))
  try {
    await pool.query(schemaSql)
    const run = await pool.query(
      `select id, name, status, dry_run, estimate_usd, spent_usd, brand_id, brand_name, created_at
       from quickstart_runs order by updated_at desc nulls last, created_at desc, id desc limit 1`,
    )
    const row = run.rows[0]
    if (!row) return null
    const results = await pool.query(
      `select collector_id, city, question, answer_text, cost_usd, labels, error
       from quickstart_results where run_id = $1 order by id`,
      [row.id],
    )
    const brandId = typeof row.brand_id === "string" ? row.brand_id : null
    return {
      runId: String(row.id),
      name: String(row.name),
      status: String(row.status),
      dryRun: Boolean(row.dry_run),
      spentUsd: Number(row.spent_usd ?? 0),
      estimateUsd: Number(row.estimate_usd ?? 0),
      brandId,
      brandName: typeof row.brand_name === "string" ? row.brand_name : null,
      createdAt: new Date(row.created_at).toISOString(),
      answers: results.rows.map((item) => {
        const labels = asLabels(item.labels)
        const flags = brandFlags(labels, brandId)
        return {
          collectorId: String(item.collector_id),
          city: item.city ?? null,
          question: String(item.question),
          answerText: item.answer_text,
          costUsd: Number(item.cost_usd ?? 0),
          error: item.error,
          labels,
          named: flags.named,
          recommended: flags.recommended,
        }
      }),
    }
  } finally {
    await pool.end()
  }
}

export type QuickstartPageData = {
  databaseConfigured: boolean
  databaseError: boolean
  run: QuickstartRunView | null
}

export async function loadQuickstartPage(
  databaseUrl: string | undefined,
  read: (connectionString: string) => Promise<QuickstartRunView | null> = readLatestQuickstartRun,
): Promise<QuickstartPageData> {
  if (!databaseUrl) return { databaseConfigured: false, databaseError: false, run: null }
  try {
    return { databaseConfigured: true, databaseError: false, run: await read(databaseUrl) }
  } catch {
    return { databaseConfigured: true, databaseError: true, run: null }
  }
}

function requestHostname(host: string): string | null {
  const trimmed = host.trim().toLowerCase()
  if (!trimmed) return null
  if (trimmed.startsWith("[")) {
    const end = trimmed.indexOf("]")
    if (end === -1) return null
    return trimmed.slice(1, end)
  }
  return trimmed.split(":")[0] || null
}

export function localQuickstartAllowed(env: Record<string, string | undefined>, host: string | null): boolean {
  if (env.APP_LOCAL_QUICKSTART !== "true") return false
  if (!host) return false
  const hostname = requestHostname(host)
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1"
}
