import type { SessionIdentity } from "../auth/session"
import { withTenantRead } from "../tenant/tenant-query"

export interface RunProgressData {
  status: string
  planned: number
  completed: number
  failed: number
  queued: number
  leased: number
  unavailable: Array<{ key: string; reason: string }>
  /** Targets the run was planned on, as a customer would name them. */
  surfaces: Array<{ key: string; label: string; apiEstimate: boolean }>
  snapshotId: string | null
}

interface RunRow {
  status: string
  unavailable: unknown
  targets: unknown
  snapshot_id: string | null
}

const SURFACE_LABELS: Record<string, { label: string; apiEstimate: boolean }> = {
  "openai-web-search": { label: "ChatGPT model via the OpenAI API (web search)", apiEstimate: true },
  "anthropic-web-search": { label: "Claude model via the Anthropic API (web search)", apiEstimate: true },
  "google-ai-overview": { label: "Google AI Overviews (licensed feed)", apiEstimate: false },
  "chatgpt-consumer": { label: "ChatGPT consumer app (licensed feed)", apiEstimate: false },
  "fake-web": { label: "Test target (fake answers, development only)", apiEstimate: false },
}

export function readSurfaces(value: unknown): RunProgressData["surfaces"] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    const key = (item as { key?: unknown } | null)?.key
    if (typeof key !== "string") return []
    const known = SURFACE_LABELS[key]
    return [{ key, label: known?.label ?? key, apiEstimate: known?.apiEstimate ?? false }]
  })
}

function readUnavailable(value: unknown): RunProgressData["unavailable"] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    const entry = item as { key?: unknown; reason?: unknown } | null
    return typeof entry?.key === "string" && typeof entry.reason === "string" ? [{ key: entry.key, reason: entry.reason }] : []
  })
}

/** Reads through RLS, so another tenant's run id yields null exactly like a missing one. */
export function getRunProgress(identity: SessionIdentity, runId: string): Promise<RunProgressData | null> {
  return withTenantRead(identity, async (client) => {
    const run = await client.query<RunRow>(
      `select r.status, r.plan -> 'unavailable' as unavailable, r.plan -> 'targets' as targets, s.id as snapshot_id
       from public.measurement_runs r left join public.report_snapshots s on s.run_id = r.id
       where r.id = $1
       limit 1`,
      [runId],
    )
    if (!run.rows[0]) return null
    const counts = await client.query<{ status: string; total: string }>(
      "select status, count(*) as total from public.measurement_tasks where run_id = $1 group by status",
      [runId],
    )
    const byStatus = new Map(counts.rows.map((row) => [row.status, Number(row.total)]))
    return {
      status: run.rows[0].status,
      planned: [...byStatus.values()].reduce((sum, count) => sum + count, 0),
      completed: byStatus.get("completed") ?? 0,
      failed: byStatus.get("failed") ?? 0,
      queued: byStatus.get("queued") ?? 0,
      leased: byStatus.get("leased") ?? 0,
      unavailable: readUnavailable(run.rows[0].unavailable),
      surfaces: readSurfaces(run.rows[0].targets),
      snapshotId: run.rows[0].snapshot_id,
    }
  })
}
