import type { SessionIdentity } from "@/server/auth/session"
import type { ReportSnapshotPayload } from "@/server/measurement/analysis/scoring"
import { withTenantRead } from "@/server/tenant/tenant-query"

import { rapidReportFixture } from "./fixtures"
import { withChangeSince } from "./snapshot-comparison"
import { projectSnapshot, type CompetitorNames } from "./snapshot-projection"
import type { ReportFilters, SurfaceId, VisibilityReport } from "./types"

type LatestSnapshot = {
  payload: ReportSnapshotPayload
  definition: unknown
  /** The newest earlier snapshot of the same study and comparability key from a completed run, if any. */
  previous?: ReportSnapshotPayload | null
  tracked?: boolean
}
export type LatestSnapshotReader = (identity: SessionIdentity) => Promise<LatestSnapshot | null>

const LATEST_SNAPSHOT_SQL = `
  select s.payload, v.definition, prev.payload as previous, r.idempotency_key like 'tracking:%' as tracked
  from public.study_report_pointers p
  join public.report_snapshots s on s.id = p.latest_snapshot_id and s.organization_id = p.organization_id
  join public.study_versions v on v.id = s.study_version_id and v.organization_id = s.organization_id
  join public.measurement_runs r on r.id = s.run_id and r.organization_id = s.organization_id
  left join lateral (
    select ps.payload
    from public.report_snapshots ps
    join public.measurement_runs pr on pr.id = ps.run_id and pr.organization_id = ps.organization_id
    where ps.organization_id = s.organization_id and ps.study_id = s.study_id
      and ps.comparability_key = s.comparability_key and ps.id <> s.id
      and pr.status = 'completed' and pr.created_at < r.created_at
    order by pr.created_at desc
    limit 1
  ) prev on true
  order by p.updated_at desc
  limit 1`

const readLatestSnapshot: LatestSnapshotReader = (identity) =>
  withTenantRead(identity, async (client) => {
    const result = await client.query<LatestSnapshot>(LATEST_SNAPSHOT_SQL)
    return result.rows[0] ?? null
  })

const surfaceLabels: Record<SurfaceId, string> = {
  chatgpt: "ChatGPT",
  "google-ai-overviews": "Google AI Overviews",
  claude: "Claude",
}

function cloneReport(report: VisibilityReport): VisibilityReport {
  return structuredClone(report)
}

function competitorNames(definition: unknown): CompetitorNames {
  const competitors = (definition as { competitors?: unknown } | null)?.competitors
  if (!Array.isArray(competitors)) return {}
  const entries = competitors
    .filter((entry): entry is { id: string; name: string } => typeof entry?.id === "string" && typeof entry?.name === "string")
    .map((entry) => [entry.id, entry.name] as const)
  return Object.fromEntries(entries)
}

function sampleReport(filters: ReportFilters): VisibilityReport {
  const report = cloneReport(rapidReportFixture)
  report.sample = true
  report.scope = { ...filters, surfaces: [...filters.surfaces] }
  report.surfaces = report.surfaces.filter((surface) => filters.surfaces.includes(surface.id as typeof filters.surfaces[number]))
  const selectedLabels = new Set(filters.surfaces.map((surface) => surfaceLabels[surface]))
  report.outcomes = report.outcomes
    .map((outcome) => ({
      ...outcome,
      surfaces: outcome.surfaces.filter((surface) => selectedLabels.has(surface)),
    }))
    .filter((outcome) => outcome.surfaces.length > 0)
  report.citations = report.citations
    .map((citation) => ({
      ...citation,
      surfaces: citation.surfaces.filter((surface) => selectedLabels.has(surface)),
    }))
    .filter((citation) => citation.surfaces.length > 0)
  return report
}

export async function getVisibilityReport(
  filters: ReportFilters,
  identity?: SessionIdentity | null,
  readSnapshot: LatestSnapshotReader = readLatestSnapshot,
): Promise<VisibilityReport | null> {
  if (!identity) return process.env.APP_SAMPLE_REPORT === "true" ? sampleReport(filters) : null
  const latest = await readSnapshot(identity)
  if (!latest) return null
  const names = competitorNames(latest.definition)
  const report = { ...projectSnapshot(latest.payload, filters, names), kind: latest.tracked ? "scheduled" as const : "rapid" as const }
  return latest.previous ? withChangeSince(report, projectSnapshot(latest.previous, filters, names)) : report
}

export function withUnavailableSurface(
  sourceReport: VisibilityReport,
  surfaceId: SurfaceId,
): VisibilityReport {
  const report = cloneReport(sourceReport)
  report.surfaces = report.surfaces.map((surface) =>
    surface.id === surfaceId
      ? {
          ...surface,
          score: null,
          scoreChange: null,
          availability: "unavailable",
          explanation: `${surface.label} unavailable for this run`,
        }
      : surface,
  )
  return report
}
