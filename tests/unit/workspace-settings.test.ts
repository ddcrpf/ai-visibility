import { describe, expect, it } from "vitest"

import { isOpenSubscription, type SubscriptionRow } from "@/server/billing/subscriptions"
import { planStatusLabel, scopeLabel, studyScopeFromDefinition } from "@/server/settings/workspace-settings"
import { currentPlanFromSubscription } from "@/components/billing/checkout-panel"

const definition = {
  brand: { id: "brand", name: "Acme Skincare", aliases: ["Acme"] },
  competitors: [{ id: "c1", name: "Minimalist", aliases: [] }, { id: "c2", name: "Foxtale", aliases: [] }],
  questions: [
    { id: "q1", text: "Which sunscreen is best?", intentId: "need.1", kind: "discovery", intent: "discovery" },
    { id: "q2", text: "Which is better, Acme or Minimalist?", intentId: "need.2", kind: "recognition", intent: "comparison" },
  ],
  market: "IN",
  language: "en",
  repetitions: 1,
  targetKeys: ["fake-web", "google-ai-overview"],
  cities: ["delhi", "mumbai"],
}

const baseRow = (): SubscriptionRow => ({
  id: "11111111-1111-4111-8111-111111111111",
  organizationId: "22222222-2222-4222-8222-222222222222",
  planId: "growth",
  status: "active",
  provider: "paddle",
  paddleSubscriptionId: "sub_01",
  paddleTransactionId: "txn_01",
  amountPaise: 200_000,
  currentPeriodEnd: "2027-01-04T09:59:00.000Z",
  lastEventAt: null,
  cancelScheduledAt: null,
})

describe("study scope", () => {
  it("names the brand, market, cities and surfaces from a stored definition", () => {
    expect(studyScopeFromDefinition(definition)).toEqual({
      brandName: "Acme Skincare",
      brandAliases: ["Acme"],
      competitors: ["Minimalist", "Foxtale"],
      market: "India",
      language: "English",
      cities: ["Delhi", "Mumbai"],
      surfaces: [
        { key: "fake-web", label: "Test target (fake answers, development only)", apiEstimate: false },
        { key: "google-ai-overview", label: "Google AI Overviews (licensed feed)", apiEstimate: false },
      ],
      questionCount: 2,
      intents: ["Discovery", "Comparison"],
    })
  })

  it("prefers the brand table name and returns null for an unreadable definition", () => {
    expect(studyScopeFromDefinition(definition, "Acme India")?.brandName).toBe("Acme India")
    expect(studyScopeFromDefinition({ market: "IN" })).toBeNull()
    expect(scopeLabel("market", "FR")).toBe("FR")
    expect(scopeLabel("language", "hi-Latn")).toBe("Hinglish")
  })
})

describe("plan status", () => {
  it("describes each subscription status honestly, including no plan", () => {
    expect(planStatusLabel(null)).toEqual({ plan: "No plan", status: "This workspace has not subscribed yet." })
    expect(planStatusLabel(baseRow()).plan).toBe("Growth")
    expect(planStatusLabel(baseRow()).status).toMatch(/Active until/)
    expect(planStatusLabel({ ...baseRow(), cancelScheduledAt: "2027-01-04T09:59:00.000Z" }).status).toMatch(/will not renew/)
    expect(planStatusLabel({ ...baseRow(), status: "pending" }).status).toMatch(/has not been recorded/)
    expect(planStatusLabel({ ...baseRow(), status: "past_due" }).status).toMatch(/failed/)
    expect(planStatusLabel({ ...baseRow(), status: "cancelled" })).toEqual({ plan: "Growth", status: "Cancelled. Access until 4/1/2027." })
  })

  it("treats only in-force and mid-checkout rows as occupying the workspace", () => {
    expect(isOpenSubscription(baseRow())).toBe(true)
    expect(isOpenSubscription({ ...baseRow(), status: "pending" })).toBe(true)
    expect(isOpenSubscription({ ...baseRow(), status: "cancelled" })).toBe(false)
    expect(isOpenSubscription(null)).toBe(false)
  })
})

describe("current plan view", () => {
  const dateLabel = () => "4/1/2027"

  it("turns an open subscription into the billing-page current plan, and ignores a cancelled one", () => {
    expect(currentPlanFromSubscription(baseRow(), { dateLabel })).toMatchObject({
      planId: "growth", status: "active", periodEndLabel: "4/1/2027", cancelScheduled: false, continueHref: null,
    })
    const pending = currentPlanFromSubscription({ ...baseRow(), status: "pending" }, { dateLabel })
    expect(pending?.continueHref).toBe(`/billing/pay?subscription=${baseRow().id}`)
    expect(currentPlanFromSubscription({ ...baseRow(), status: "cancelled" }, { dateLabel })).toBeNull()
  })
})
