import { describe, expect, it } from "vitest"

import { cancelledPlanCopy } from "@/server/billing/cancelled-plan-copy"
import { studyScopeFromDefinition } from "@/server/settings/workspace-settings"

const now = new Date("2026-12-08T00:00:00Z")

describe("cancelled plan copy", () => {
  it("says access until a future period end and access ended for a past one", () => {
    expect(cancelledPlanCopy("Growth", "2027-01-04T00:00:00Z", now)).toMatch(/^Growth was cancelled\. Access until /)
    expect(cancelledPlanCopy("Growth", "2026-01-04T00:00:00Z", now)).toMatch(/^Growth was cancelled\. Access ended /)
    expect(cancelledPlanCopy("Growth", null, now)).toBe("Growth was cancelled.")
    expect(cancelledPlanCopy("Cancelled", "2026-01-04T00:00:00Z", now)).toMatch(/^Cancelled\. Access ended /)
  })
})

const definition = {
  brand: { id: "brand", name: "Acme Skincare", aliases: ["Acme"] },
  competitors: [{ id: "c1", name: "Minimalist", aliases: [] }],
  questions: [
    { id: "q1", text: "Which sunscreen is best?", intentId: "need.1", kind: "discovery", intent: "discovery" },
  ],
  market: "IN",
  language: "en",
  repetitions: 1,
  targetKeys: ["openai-web-search", "google-ai-overview", "chatgpt-consumer"],
  cities: ["delhi"],
}

describe("settings surfaces", () => {
  it("lists only the targets the latest run planned", () => {
    const scope = studyScopeFromDefinition(definition, undefined, [{ key: "openai-web-search" }])
    expect(scope?.surfaces.map((s) => s.key)).toEqual(["openai-web-search"])
  })

  it("falls back to the study definition when there is no run", () => {
    expect(studyScopeFromDefinition(definition)?.surfaces).toHaveLength(3)
    expect(studyScopeFromDefinition(definition, undefined, null)?.surfaces).toHaveLength(3)
  })
})
