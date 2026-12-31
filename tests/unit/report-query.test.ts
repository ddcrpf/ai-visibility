import { afterEach, describe, expect, it, vi } from "vitest"

import { getVisibilityReport } from "@/features/reporting/queries"
import { defaultReportFilters } from "@/features/reporting/search-params"
import type { ReportSnapshotPayload } from "@/server/measurement/analysis/scoring"
import type { SessionIdentity } from "@/server/auth/session"

const identity: SessionIdentity = { userId: "u1", clerkOrgId: "org_1", organizationId: "o1" }

afterEach(() => vi.unstubAllEnvs())

describe("visibility report query", () => {
  it("keeps evidence consistent with the selected surfaces", async () => {
    const report = await getVisibilityReport({ ...defaultReportFilters, surfaces: ["claude"] })

    expect(report?.surfaces.map((surface) => surface.id)).toEqual(["claude"])
    expect(report?.outcomes.every((outcome) => outcome.surfaces.every((surface) => surface === "Claude"))).toBe(true)
    expect(report?.citations.every((citation) => citation.surfaces.every((surface) => surface === "Claude"))).toBe(true)
  })

  it("returns null without an identity when sample mode is off", async () => {
    vi.stubEnv("APP_SAMPLE_REPORT", "")

    expect(await getVisibilityReport(defaultReportFilters)).toBeNull()
  })

  it("projects the latest snapshot read through the tenant", async () => {
    const run = vi.fn(async () => ({ payload: minimalPayload(), definition: { competitors: [] } }))

    const report = await getVisibilityReport(defaultReportFilters, identity, run)

    expect(report?.brandName).toBe("Acme")
    expect(report?.takeaway).toContain("Recommended: not measured yet")
  })

  it("labels a scheduled run as tracked and compares it with the previous comparable snapshot", async () => {
    const metric = (numerator: number) => ({ numerator, denominator: 10, value: numerator / 10 })
    const latest = { ...minimalPayload(), overall: { brandInclusion: metric(6), includedTargets: [] } }
    const previous = { ...minimalPayload(), runId: "run-0", overall: { brandInclusion: metric(4), includedTargets: [] } }
    const report = await getVisibilityReport(defaultReportFilters, identity, async () => ({
      payload: latest, previous, tracked: true, definition: { competitors: [] },
    }))

    expect(report).toMatchObject({ kind: "scheduled", score: null, namedScore: 60, scoreChange: null, metrics: { mentions: 6, mentionChange: 2 } })
  })

  it("shows no change without a previous comparable snapshot", async () => {
    const report = await getVisibilityReport(defaultReportFilters, identity, async () => ({ payload: minimalPayload(), previous: null, definition: {} }))

    expect(report).toMatchObject({ kind: "rapid", scoreChange: null })
  })

  it("returns null for an identity without a snapshot", async () => {
    expect(await getVisibilityReport(defaultReportFilters, identity, async () => null)).toBeNull()
  })
})

function minimalPayload(): ReportSnapshotPayload {
  const empty = { numerator: 0, denominator: 0, value: null }
  return {
    scoringVersion: "scoring-v1",
    extractionVersion: "entities-v1",
    label: "API-backed estimate",
    runId: "run-1",
    runStatus: "completed",
    studyVersionId: "sv-1",
    comparabilityKey: "k".repeat(64),
    brand: "Acme",
    market: "global",
    language: "english",
    generatedAt: "2026-11-01T10:00:00.000Z",
    questionCount: 0,
    targets: [],
    overall: { brandInclusion: empty, includedTargets: [] },
    evidence: [],
  }
}
