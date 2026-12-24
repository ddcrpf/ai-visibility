import { describe, expect, it } from "vitest"

import { defaultReportFilters } from "@/features/reporting/search-params"
import { projectSnapshot } from "@/features/reporting/snapshot-projection"
import type { CityMetrics, ReportSnapshotPayload } from "@/server/measurement/analysis/scoring"

const metric = (numerator: number, denominator: number) => ({
  numerator, denominator, value: denominator === 0 ? null : numerator / denominator,
})

function city(id: string, brand: [number, number], rival: [number, number]): CityMetrics {
  return {
    city: id, observed: brand[1], brandInclusion: metric(...brand),
    competitorInclusion: { c1: metric(...rival), c2: metric(0, brand[1]) },
    citationPresence: metric(1, brand[1]), shareOfVoice: metric(1, 2), topDomains: [{ domain: `${id}.example`, count: 2 }],
    discovered: [{ name: `${id} Rx`, count: 2 }],
  }
}

function payload(overrides: Partial<ReportSnapshotPayload> = {}): ReportSnapshotPayload {
  return {
    scoringVersion: "scoring-v1", extractionVersion: "entities-v1", label: "API-backed estimate",
    runId: "run-1", runStatus: "completed", studyVersionId: "sv-1", comparabilityKey: "k".repeat(64),
    brand: "Acme", market: "IN", language: "en", generatedAt: "2026-11-01T10:00:00.000Z", questionCount: 3,
    targets: [], overall: { brandInclusion: metric(0, 0), includedTargets: [] }, evidence: [],
    ...overrides,
  }
}

const names = { c1: "Globex", c2: "Initech" }

describe("projectSnapshot cities", () => {
  it("groups the score, named competitors and cited domains by city and names the cities in the takeaway", () => {
    const report = projectSnapshot(payload({
      cities: [city("delhi", [1, 4], [3, 4]), city("bengaluru", [2, 2], [0, 2])],
      overall: { brandInclusion: { numerator: 3, denominator: 6, value: 0.625 }, includedTargets: ["openai-web-search"] },
    }), defaultReportFilters, names)

    expect(report.score).toBeNull()
    expect(report.namedScore).toBe(63)
    expect(report.takeaway).toContain("Recommended: not measured yet")
    expect(report.cities).toEqual([
      { id: "delhi", name: "Delhi", score: null, range: null, named: { score: 25, range: { low: 4.6, high: 69.9 }, answers: 4, numerator: 1, denominator: 4 }, answers: 4, competitors: [{ name: "Globex", coverage: 75 }], alsoRecommended: [{ name: "delhi Rx", count: 2 }], domains: [{ domain: "delhi.example", count: 2 }] },
      { id: "bengaluru", name: "Bengaluru", score: null, range: null, named: { score: 100, range: { low: 34.2, high: 100 }, answers: 2, numerator: 2, denominator: 2 }, answers: 2, competitors: [], alsoRecommended: [{ name: "bengaluru Rx", count: 2 }], domains: [{ domain: "bengaluru.example", count: 2 }] },
    ])
  })

  it("shows no other recommended businesses for snapshots extracted before entities-v2", () => {
    const older = { ...city("delhi", [1, 4], [3, 4]), discovered: undefined }
    expect(projectSnapshot(payload({ cities: [older] }), defaultReportFilters, names).cities?.[0].alsoRecommended).toEqual([])
  })

  it("has no city breakdown for reports without cities", () => {
    expect(projectSnapshot(payload(), defaultReportFilters, names).cities).toEqual([])
  })

  it("keeps a labelled city whose answers were all unclear", () => {
    const unclear = { ...city("mumbai", [1, 4], [0, 4]), brandRecommended: metric(0, 0) }
    expect(projectSnapshot(payload({ cities: [unclear] }), defaultReportFilters, names).cities?.[0].recommended).toMatchObject({
      numerator: 0,
      denominator: 0,
      score: null,
    })
  })
})
