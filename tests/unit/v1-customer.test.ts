import { describe, expect, it, vi } from "vitest"

import { GET } from "@/app/api/cron/maintenance/route"
import { measurementFixes } from "@/features/reporting/fixes"
import { surfaceStanding } from "@/features/reporting/recommendation-status"
import type { SurfaceSummary } from "@/features/reporting/types"

const secret = "cron-secret"

describe("cron route", () => {
  it("rejects a maintenance call without the cron bearer token", async () => {
    vi.stubEnv("CRON_SECRET", secret)
    const response = await GET(new Request("http://localhost/api/cron/maintenance"))
    expect(response.status).toBe(401)
    vi.unstubAllEnvs()
  })
})

describe("recommendation standing and fixes", () => {
  const surface = { id: "chatgpt", label: "ChatGPT", score: 40, scoreChange: null, mentions: 2, availability: "available", named: { score: 40, range: null, answers: 10, numerator: 4, denominator: 10 } } satisfies SurfaceSummary

  it("keeps recommended on its own denominator", () => {
    expect(surfaceStanding(surface)).toMatchObject({ namedNumerator: 4, namedDenominator: 10, absent: 6, recommended: null })
    expect(surfaceStanding({ ...surface, recommended: { score: 25, range: null, answers: 4, numerator: 1, denominator: 4 } })).toMatchObject({
      namedNumerator: 4,
      absent: 6,
      recommendedNumerator: 1,
      labelledAnswers: 4,
    })
    expect(surfaceStanding({ ...surface, availability: "unavailable", score: null }).absent).toBeNull()
  })

  it("turns a lost buyer question into a page to publish", () => {
    const fixes = measurementFixes({
      brandName: "Acme",
      intents: [{
        id: "oily",
        label: "Oily skin",
        language: "English",
        coverage: 0,
        included: 0,
        answers: 3,
        topCompetitor: null,
        lostAnswers: 2,
        lostQuestion: { question: "best sunscreen for oily skin in Mumbai", namedInstead: ["Harbor"] },
      }],
      outcomes: [],
    })
    expect(fixes[0]?.title).toContain("best sunscreen for oily skin in Mumbai")
    expect(fixes[0]?.detail).toContain("Harbor")
    expect(fixes[0]?.rerun).toMatch(/again/i)
  })
})
