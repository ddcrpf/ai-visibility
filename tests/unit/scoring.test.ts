import { wilsonRange } from "@/server/measurement/analysis/scoring-metrics"
import { describe, expect, it } from "vitest"

import { NO_ANSWER_SHOWN } from "../../src/server/measurement/contracts"

import type { EntitySpec } from "../../src/server/measurement/analysis/entities"
import {
  COVERAGE_GATE,
  SCORING_VERSION,
  comparabilityKey,
  scoreRun,
  type ObservationInput,
} from "../../src/server/measurement/analysis/scoring"
import { parseStudyDefinition, type StudyDefinition } from "../../src/server/measurement/analysis/study-definition"

const brand: EntitySpec = { id: "brand", name: "Acme", aliases: ["Acme CRM"] }
const competitors: EntitySpec[] = [
  { id: "c1", name: "Globex", aliases: [] },
  { id: "c2", name: "Initech", aliases: [] },
]

let counter = 0
function obs(
  targetKey: string,
  answerText: string,
  questionKind: ObservationInput["questionKind"] = "discovery",
  urls: string[] = [],
): ObservationInput {
  counter += 1
  return {
    taskId: `task-${counter}`,
    targetKey,
    questionId: `q-${counter}`,
    questionKind,
    answerText,
    citations: urls.map((url) => ({ url, title: "t" })),
  }
}

function score(observations: ObservationInput[], planned: Record<string, number>, extra: { failed?: Record<string, number>; unavailable?: string[] } = {}) {
  return scoreRun({
    plannedByTarget: planned,
    failedByTarget: extra.failed ?? {},
    unavailable: extra.unavailable ?? [],
    observations,
    brand,
    competitors,
  })
}

describe("wilsonRange", () => {
  it("matches the methodology notes's worked values", () => {
    expect(wilsonRange({ numerator: 3, denominator: 8, value: 0.375 })).toEqual({ low: 13.7, high: 69.4 })
    expect(wilsonRange({ numerator: 1, denominator: 240, value: 1 / 240 })).toEqual({ low: 0.1, high: 2.3 })
  })

  it("still allows a positive rate after zero hits and has no range without answers", () => {
    expect(wilsonRange({ numerator: 0, denominator: 10, value: 0 })).toEqual({ low: 0, high: 27.8 })
    expect(wilsonRange({ numerator: 0, denominator: 0, value: null })).toBeNull()
  })
})

describe("scoreRun", () => {
  it("exposes the scoring version and coverage gate", () => {
    expect(SCORING_VERSION).toBe("scoring-v1")
    expect(COVERAGE_GATE).toBe(0.6)
  })

  it("scores two fully observed targets with explicit numerators and denominators", () => {
    const result = score([
      obs("a", "Acme and Globex are good.", "discovery", ["https://www.g2.com/x?utm_source=y", "https://g2.com/z"]),
      obs("a", "Initech is fine.", "discovery", ["https://example.com/"]),
      obs("b", "Acme CRM is best.", "discovery", ["not a url"]),
      obs("b", "Try Globex.", "discovery"),
    ], { a: 2, b: 2 })

    const [a, b] = result.targets
    expect(a).toMatchObject({ targetKey: "a", status: "published", planned: 2, observed: 2, failed: 0 })
    expect(a.brandInclusion).toEqual({ numerator: 1, denominator: 2, value: 0.5 })
    expect(a.competitorInclusion).toEqual({
      c1: { numerator: 1, denominator: 2, value: 0.5 },
      c2: { numerator: 1, denominator: 2, value: 0.5 },
    })
    expect(a.citationPresence).toEqual({ numerator: 2, denominator: 2, value: 1 })
    expect(a.topDomains).toEqual([{ domain: "example.com", count: 1 }, { domain: "g2.com", count: 1 }])
    expect(b.citationPresence).toEqual({ numerator: 0, denominator: 2, value: 0 })
    expect(result.overall).toEqual({
      brandInclusion: { numerator: 2, denominator: 4, value: 0.5 },
      includedTargets: ["a", "b"],
    })
    expect(result.evidence[0]).toEqual({
      taskId: expect.any(String), targetKey: "a", questionId: expect.any(String), mentioned: ["brand", "c1"], domains: ["g2.com"], places: [], named: [],
    })
    expect(JSON.stringify(result)).not.toContain("are good")
  })

  it("marks a target with zero observations failed, never zero, and leaves it out of the headline", () => {
    const result = score([obs("a", "Acme"), obs("a", "Acme")], { a: 2, b: 2 }, { failed: { b: 2 } })
    const b = result.targets.find((t) => t.targetKey === "b")!
    expect(b).toMatchObject({ status: "failed", planned: 2, observed: 0, failed: 2 })
    expect(b.brandInclusion).toEqual({ numerator: 0, denominator: 0, value: null })
    expect(b.shareOfVoice.value).toBeNull()
    expect(result.overall.includedTargets).toEqual(["a"])
    expect(result.overall.brandInclusion).toEqual({ numerator: 2, denominator: 2, value: 1 })
  })

  it("does not let recognition answers carry a target past the gate when its discovery answers failed", () => {
    const recognition = Array.from({ length: 6 }, () => obs("a", "Acme is fine.", "recognition"))
    const result = scoreRun({
      plannedByTarget: { a: 10 }, plannedDiscoveryByTarget: { a: 4 }, failedByTarget: { a: 4 }, unavailable: [],
      observations: recognition, brand, competitors,
    })
    expect(result.targets[0].status).toBe("insufficient-coverage")
    expect(result.overall.includedTargets).toEqual([])
  })

  it("reports recommended rates over labelled answers only, and nothing when no answer is labelled", () => {
    const labelled = (text: string, recommended: string[]) => ({ ...obs("a", text), recommended })
    const result = scoreRun({
      plannedByTarget: { a: 4 }, failedByTarget: {}, unavailable: [], brand, competitors,
      observations: [labelled("Acme is great.", ["brand"]), labelled("Avoid Acme. Use Globex.", ["c1"]), obs("a", "Acme again, unlabelled.")],
    })
    expect(result.targets[0].brandInclusion).toEqual({ numerator: 3, denominator: 3, value: 1 })
    expect(result.targets[0].brandRecommended).toEqual({ numerator: 1, denominator: 2, value: 0.5 })
    expect(result.targets[0].competitorRecommended?.c1).toEqual({ numerator: 1, denominator: 2, value: 0.5 })
    expect(result.overall.brandRecommended).toEqual({ numerator: 1, denominator: 2, value: 0.5 })
    expect(result.evidence.map((entry) => entry.recommended)).toEqual([["brand"], ["c1"], undefined])

    const unlabelled = score([obs("a", "Acme")], { a: 1 })
    expect(unlabelled.targets[0].brandRecommended).toBeUndefined()
    expect(unlabelled.overall.brandRecommended).toBeUndefined()
  })

  it("leaves an unclear label out of that brand's recommended rate instead of counting it as no", () => {
    const labelled = (recommended: string[], unclear: string[]) => ({ ...obs("a", "Acme and Globex."), recommended, unclear })
    const result = scoreRun({
      plannedByTarget: { a: 3 }, failedByTarget: {}, unavailable: [], brand, competitors,
      observations: [labelled(["brand"], []), labelled([], ["brand"]), labelled(["c1"], [])],
    })
    expect(result.targets[0].brandRecommended).toEqual({ numerator: 1, denominator: 2, value: 0.5 })
    expect(result.targets[0].competitorRecommended?.c1).toEqual({ numerator: 1, denominator: 3, value: 0.3333 })
  })

  it("keeps the named index count equal to the raw named count when needs have different answer counts", () => {
    const questions = [
      { id: "need-a", text: "need a", intentId: "need-a", kind: "discovery" as const },
      { id: "need-b", text: "need b", intentId: "need-b", kind: "discovery" as const },
    ]
    const observations = [
      ...Array.from({ length: 20 }, (_, index) => ({ ...obs("a", "Acme"), questionId: "need-a", taskId: `a-${index}` })),
      ...Array.from({ length: 4 }, (_, index) => ({ ...obs("a", "Globex"), questionId: "need-b", taskId: `b-${index}` })),
    ]
    const result = scoreRun({
      plannedByTarget: { a: 24 }, failedByTarget: {}, unavailable: [], brand, competitors, questions, observations,
    })
    const named = result.targets[0].brandIndex?.named
    const namedSum = named?.byNeed.reduce((sum, need) => sum + need.sum, 0)

    expect(result.targets[0].brandInclusion).toEqual({ numerator: 20, denominator: 24, value: 0.8333 })
    expect(named).toMatchObject({ value: 0.5, decided: 24 })
    expect(namedSum).toBe(result.targets[0].brandInclusion.numerator)
    expect(named?.decided).toBe(result.targets[0].brandInclusion.denominator)
  })

  it("withholds the recommended score when a need has answers but no labels", () => {
    const questions = [
      { id: "need-a", text: "need a", intentId: "need-a", kind: "discovery" as const },
      { id: "need-b", text: "need b", intentId: "need-b", kind: "discovery" as const },
    ]
    const observations = [
      ...Array.from({ length: 24 }, (_, index) => ({
        ...obs("a", "Acme"), questionId: "need-a", taskId: `a-${index}`, recommended: ["brand"],
      })),
      ...Array.from({ length: 24 }, (_, index) => ({
        ...obs("a", "Acme"), questionId: "need-b", taskId: `b-${index}`,
      })),
    ]
    const result = scoreRun({
      plannedByTarget: { a: 48 }, failedByTarget: {}, unavailable: [], brand, competitors, questions, observations,
    })
    const recommended = result.targets[0].brandIndex?.recommended

    expect(result.targets[0].brandRecommended).toEqual({ numerator: 24, denominator: 24, value: 1 })
    expect(recommended?.value).toBeNull()
    expect(recommended?.range).toBeNull()
    expect(recommended?.missing.some((item) => item.endsWith("/need-b"))).toBe(true)
  })

  it("withholds the recommended score when one city has no labels for one need", () => {
    const questions = [
      { id: "need-a", text: "need a", intentId: "need-a", kind: "discovery" as const },
      { id: "need-b", text: "need b", intentId: "need-b", kind: "discovery" as const },
    ]
    const observations = [
      { ...obs("a", "Acme"), questionId: "need-a", city: "mumbai", taskId: "mumbai-a", recommended: ["brand"] },
      { ...obs("a", "Acme"), questionId: "need-b", city: "mumbai", taskId: "mumbai-b", recommended: ["brand"] },
      { ...obs("a", "Acme"), questionId: "need-b", city: "delhi", taskId: "delhi-b" },
    ]
    const result = scoreRun({
      plannedByTarget: { a: 3 }, failedByTarget: {}, unavailable: [], brand, competitors, questions,
      cities: ["delhi", "mumbai"], observations,
    })
    const recommended = result.targets[0].brandIndex?.recommended

    expect(recommended?.value).toBeNull()
    expect(recommended?.range).toBeNull()
    expect(recommended?.missing).toContain("delhi/need-b")
  })

  it("withholds the recommended score when one wording in a need has no labels in a city", () => {
    const questions = [
      { id: "q1", text: "wording one", intentId: "need-a", kind: "discovery" as const },
      { id: "q2", text: "wording two", intentId: "need-a", kind: "discovery" as const },
    ]
    const observations = [
      { ...obs("a", "Acme"), questionId: "q1", city: "mumbai", taskId: "mumbai-q1", recommended: ["brand"] },
      { ...obs("a", "Acme"), questionId: "q2", city: "mumbai", taskId: "mumbai-q2", recommended: ["brand"] },
      { ...obs("a", "Acme"), questionId: "q1", city: "delhi", taskId: "delhi-q1", recommended: ["brand"] },
      { ...obs("a", "Acme"), questionId: "q2", city: "delhi", taskId: "delhi-q2" },
    ]
    const result = scoreRun({
      plannedByTarget: { a: 4 }, failedByTarget: {}, unavailable: [], brand, competitors, questions,
      cities: ["delhi", "mumbai"], observations,
    })

    expect(result.targets[0].brandIndex?.recommended?.value).toBeNull()
    expect(result.targets[0].brandIndex?.recommended?.range).toBeNull()
  })

  it("still scores a fully labelled run with two wordings in one need", () => {
    const questions = [
      { id: "q1", text: "wording one", intentId: "need-a", kind: "discovery" as const },
      { id: "q2", text: "wording two", intentId: "need-a", kind: "discovery" as const },
    ]
    const observations = [
      { ...obs("a", "Acme"), questionId: "q1", city: "mumbai", taskId: "mumbai-q1", recommended: ["brand"] },
      { ...obs("a", "Acme"), questionId: "q2", city: "mumbai", taskId: "mumbai-q2", recommended: ["brand"] },
      { ...obs("a", "Acme"), questionId: "q1", city: "delhi", taskId: "delhi-q1", recommended: ["brand"] },
      { ...obs("a", "Acme"), questionId: "q2", city: "delhi", taskId: "delhi-q2", recommended: ["brand"] },
    ]
    const result = scoreRun({
      plannedByTarget: { a: 4 }, failedByTarget: {}, unavailable: [], brand, competitors, questions,
      cities: ["delhi", "mumbai"], observations,
    })

    expect(result.targets[0].brandIndex?.recommended?.value).toBe(1)
  })

  it("builds the brand's score need by need, so a need asked more often does not weigh more", () => {
    const asked = (questionId: string, text: string) => ({ ...obs("a", text), questionId, recommended: text.includes("Acme") ? ["brand"] : [] })
    const questions = ["q1", "q2", "q3"].map((id) => ({ id, text: id, intentId: id === "q3" ? "need-b" : "need-a", kind: "discovery" as const }))
    const result = scoreRun({
      plannedByTarget: { a: 5 }, failedByTarget: {}, unavailable: [], brand, competitors, questions,
      observations: [asked("q1", "Acme"), asked("q1", "Acme"), asked("q1", "Acme"), asked("q2", "Globex"), asked("q3", "Globex")],
    })
    expect(result.targets[0].brandInclusion.value).toBe(0.6)
    expect(result.targets[0].brandIndex?.named.value).toBe(0.25)
    expect(result.targets[0].brandIndex?.recommended).toMatchObject({ value: 0.25, decided: 5, undecided: 0 })
  })

  it("reports a target below the coverage gate as insufficient-coverage", () => {
    const result = score([obs("a", "Acme"), obs("b", "Acme"), obs("b", "Globex")], { a: 2, b: 2 }, { failed: { a: 1 } })
    expect(result.targets[0]).toMatchObject({ status: "insufficient-coverage", planned: 2, observed: 1, failed: 1 })
    expect(result.targets[0].brandInclusion).toEqual({ numerator: 1, denominator: 1, value: 1 })
    expect(result.overall.includedTargets).toEqual(["b"])
    expect(result.overall.brandInclusion).toEqual({ numerator: 1, denominator: 2, value: 0.5 })
  })

  it("lists unavailable targets without scoring them", () => {
    const result = score([obs("a", "Acme")], { a: 1 }, { unavailable: ["google-ai-overviews"] })
    expect(result.targets.map((t) => [t.targetKey, t.status])).toEqual([["a", "published"], ["google-ai-overviews", "unavailable"]])
    expect(result.targets[1].brandInclusion.value).toBeNull()
    expect(result.overall.includedTargets).toEqual(["a"])
  })

  it("excludes recognition questions from brand inclusion denominators but not citation presence", () => {
    const result = score([
      obs("a", "Acme is great.", "recognition", ["https://acme.com"]),
      obs("a", "Globex wins.", "discovery"),
      obs("a", "Acme rocks.", "discovery"),
    ], { a: 3 })
    const [a] = result.targets
    expect(a.brandInclusion).toEqual({ numerator: 1, denominator: 2, value: 0.5 })
    expect(a.competitorInclusion.c1).toEqual({ numerator: 1, denominator: 2, value: 0.5 })
    expect(a.citationPresence).toEqual({ numerator: 1, denominator: 3, value: 0.3333 })
    expect(result.evidence).toHaveLength(3)
  })

  it("computes share of voice as brand mentions over tracked-entity mentions in discovery answers", () => {
    const result = score([
      obs("a", "Acme, Globex and Initech."),
      obs("a", "Globex only. Globex again."),
      obs("a", "Acme CRM alone."),
      obs("a", "Acme only.", "recognition"),
    ], { a: 4 })
    expect(result.targets[0].shareOfVoice).toEqual({ numerator: 2, denominator: 5, value: 0.4 })
  })

  it("ranks top domains by count then name and keeps ten", () => {
    const urls = Array.from({ length: 12 }, (_, i) => `https://d${String(i).padStart(2, "0")}.com`)
    const result = score([obs("a", "x", "discovery", urls), obs("a", "y", "discovery", ["https://d11.com/p"])], { a: 2 })
    const top = result.targets[0].topDomains
    expect(top).toHaveLength(10)
    expect(top[0]).toEqual({ domain: "d11.com", count: 2 })
    expect(top[1]).toEqual({ domain: "d00.com", count: 1 })
  })
})

describe("comparabilityKey", () => {
  const definition: StudyDefinition = {
    brand: { id: "brand", name: "Acme", aliases: [] },
    competitors: [],
    questions: [
      { id: "q1", text: "a", intentId: "i1", kind: "discovery" },
      { id: "q2", text: "b", intentId: "i2", kind: "recognition" },
    ],
    market: "US",
    language: "en",
    repetitions: 1,
    targetKeys: ["x", "y"],
  }
  const targets = [
    { key: "x", connectorId: "cx", connectorVersion: "1" },
    { key: "y", connectorId: "cy", connectorVersion: "1" },
  ]
  const key = comparabilityKey(definition, targets, SCORING_VERSION)

  it("is a stable sha256 hex under target and question reordering and duplicate ids", () => {
    expect(key).toMatch(/^[a-f0-9]{64}$/)
    const reordered = { ...definition, questions: [...definition.questions].reverse() }
    expect(comparabilityKey(reordered, [...targets].reverse(), SCORING_VERSION)).toBe(key)
    const duplicated = { ...definition, questions: [...definition.questions, definition.questions[0]] }
    expect(comparabilityKey(duplicated, [...targets, targets[0]], SCORING_VERSION)).toBe(key)
  })

  it("changes with the scoring version, target set, market or collection method", () => {
    expect(comparabilityKey(definition, targets, "scoring-v2")).not.toBe(key)
    expect(comparabilityKey(definition, [targets[0]], SCORING_VERSION)).not.toBe(key)
    expect(comparabilityKey({ ...definition, market: "IN" }, targets, SCORING_VERSION)).not.toBe(key)
    expect(comparabilityKey(definition, [targets[0], { ...targets[1], connectorVersion: "2" }], SCORING_VERSION)).not.toBe(key)
    expect(comparabilityKey(definition, [targets[0], { ...targets[1], connectorId: "other" }], SCORING_VERSION)).not.toBe(key)
    expect(comparabilityKey(definition, [targets[0], { ...targets[1], model: "model-b" }], SCORING_VERSION)).not.toBe(key)
    expect(comparabilityKey(definition, [targets[0], { ...targets[1], sourceClass: "consumer-capture" }], SCORING_VERSION)).not.toBe(key)
    expect(comparabilityKey({ ...definition, repetitions: 3 }, targets, SCORING_VERSION)).not.toBe(key)
  })

  it("changes with the brand name or the competitor set, not with alias order, case or whitespace", () => {
    const rival = { id: "c1", name: "Globex", aliases: ["GBX", "Globex Corp"] }
    const withRival = { ...definition, competitors: [rival] }
    expect(comparabilityKey({ ...definition, brand: { ...definition.brand, name: "Initech" } }, targets, SCORING_VERSION)).not.toBe(key)
    expect(comparabilityKey(withRival, targets, SCORING_VERSION)).not.toBe(key)
    const rivalKey = comparabilityKey(withRival, targets, SCORING_VERSION)
    const second = { id: "c2", name: "Hooli", aliases: [] }
    expect(comparabilityKey({ ...definition, competitors: [rival, second] }, targets, SCORING_VERSION)).not.toBe(rivalKey)
    const renamedAlias = { ...definition, competitors: [{ ...rival, aliases: ["GBX"] }] }
    expect(comparabilityKey(renamedAlias, targets, SCORING_VERSION)).not.toBe(rivalKey)
    const cosmetic = {
      ...definition,
      brand: { ...definition.brand, id: "other-id", name: "  ACME ", aliases: [] },
      competitors: [{ id: "x9", name: " globex", aliases: ["globex corp ", "gbx"] }],
    }
    expect(comparabilityKey(cosmetic, targets, SCORING_VERSION)).toBe(rivalKey)
    const brandAliases = { ...definition, brand: { ...definition.brand, aliases: ["A", "B"] } }
    const reorderedAliases = { ...definition, brand: { ...definition.brand, aliases: ["b", "a"] } }
    expect(comparabilityKey(brandAliases, targets, SCORING_VERSION)).toBe(comparabilityKey(reorderedAliases, targets, SCORING_VERSION))
    expect(comparabilityKey(brandAliases, targets, SCORING_VERSION)).not.toBe(key)
  })

  it("changes when a question is reworded or changes kind", () => {
    const reworded = { ...definition, questions: [{ ...definition.questions[0], text: "a, reworded" }, definition.questions[1]] }
    expect(comparabilityKey(reworded, targets, SCORING_VERSION)).not.toBe(key)
    const rekinded = { ...definition, questions: [{ ...definition.questions[0], kind: "recognition" as const }, definition.questions[1]] }
    expect(comparabilityKey(rekinded, targets, SCORING_VERSION)).not.toBe(key)
  })
})

describe("parseStudyDefinition", () => {
  const valid = {
    brand: { id: "b", name: "Acme", aliases: ["AC"] },
    competitors: [{ id: "c", name: "Globex", aliases: [] }],
    questions: [{ id: "q1", text: "Best CRM?", intentId: "crm", kind: "discovery" }],
    market: "US",
    language: "en",
    repetitions: 2,
    targetKeys: ["fake-web"],
  }

  it("accepts the shared study definition shape", () => {
    expect(parseStudyDefinition(valid)).toEqual(valid)
  })

  it("rejects legacy and malformed definitions", () => {
    expect(parseStudyDefinition({})).toBeNull()
    expect(parseStudyDefinition(null)).toBeNull()
    expect(parseStudyDefinition({ ...valid, brand: { id: "b", name: "", aliases: [] } })).toBeNull()
    expect(parseStudyDefinition({ ...valid, questions: [{ ...valid.questions[0], kind: "other" }] })).toBeNull()
    expect(parseStudyDefinition({ ...valid, repetitions: 0 })).toBeNull()
    expect(parseStudyDefinition({ ...valid, competitors: [{ id: "c", name: "G", aliases: [1] }] })).toBeNull()
  })

  it("counts a search with no AI answer as collected but leaves it out of every rate", () => {
    const result = score([
      obs("google", "Acme and Globex are good options."),
      obs("google", "Globex is the usual choice."),
      obs("google", NO_ANSWER_SHOWN),
      obs("google", NO_ANSWER_SHOWN),
    ], { google: 4 })
    const [target] = result.targets
    expect(target).toMatchObject({ status: "published", observed: 4, answerShown: { numerator: 2, denominator: 4, value: 0.5 } })
    expect(target.brandInclusion).toMatchObject({ numerator: 1, denominator: 2 })
    expect(result.overall.brandInclusion).toMatchObject({ numerator: 1, denominator: 2 })
    expect(result.evidence).toHaveLength(2)
    expect(score([obs("api", "Acme")], { api: 1 }).targets[0]).not.toHaveProperty("answerShown")
  })

})
