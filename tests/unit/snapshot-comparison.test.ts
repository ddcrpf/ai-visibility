import { describe, expect, it } from "vitest"
import { rapidReportFixture } from "@/features/reporting/fixtures"
import { withChangeSince } from "@/features/reporting/snapshot-comparison"
import type { VisibilityReport } from "@/features/reporting/types"

function report(overrides: Partial<VisibilityReport>, surfaceScores: Record<string, number | null>): VisibilityReport {
  const base = structuredClone(rapidReportFixture)
  return {
    ...base, ...overrides,
    surfaces: base.surfaces.map((surface) => ({ ...surface, score: surface.id in surfaceScores ? surfaceScores[surface.id] : surface.score })),
  }
}

describe("withChangeSince", () => {
  it("fills score, metric and surface changes from the previous comparable report", () => {
    const metrics = { mentions: 10, mentionChange: null, averagePosition: null, positionChange: null, shareOfVoice: 25.5, shareOfVoiceChange: null }
    const current = report({ score: 60, metrics }, { chatgpt: 70, claude: 50 })
    const previous = report({ score: 52, metrics: { ...metrics, mentions: 12, shareOfVoice: 20 } }, { chatgpt: 60, claude: null })
    const compared = withChangeSince(current, previous)
    expect(compared.scoreChange).toBe(8)
    expect(compared.metrics).toMatchObject({ mentionChange: -2, shareOfVoiceChange: 5.5, positionChange: null })
    expect(Object.fromEntries(compared.surfaces.map((surface) => [surface.id, surface.scoreChange]))).toMatchObject({ chatgpt: 10, claude: null })
  })

  it("leaves a change null when either side was not measured", () => {
    const compared = withChangeSince(report({ score: null }, {}), report({ score: 40 }, {}))
    expect(compared.scoreChange).toBeNull()
  })
})
