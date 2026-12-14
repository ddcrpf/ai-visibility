import { describe, expect, it } from "vitest"

import { SCORING_VERSION, comparabilityKey, scoreRun, type ObservationInput } from "@/server/measurement/analysis/scoring"
import { parseStudyDefinition, type StudyDefinition } from "@/server/measurement/analysis/study-definition"
import { approximateLocation, DEFAULT_CITY_IDS, INDIA_CITIES, isValidCitySelection } from "@/server/measurement/cities"
import type { MeasurementTarget, PlanRequest } from "@/server/measurement/contracts"
import { createMeasurementPlan } from "@/server/measurement/planner"
import { connectorFor, TARGET_REGISTRY } from "@/server/measurement/targets"

const target: MeasurementTarget = {
  key: "t", connectorId: "t", connectorVersion: "1", sourceClass: "provider-api", model: null, enabled: true,
  markets: ["IN", "US"], languages: ["en"], supportsCitations: true,
}

const request: PlanRequest = {
  runId: "run-1", organizationId: "org-1", studyVersionId: "sv-1", market: "IN", language: "en",
  targetSelection: ["t"], questions: [{ id: "q1", text: "Fastest medicine delivery?" }], repetitions: 1, maxTasks: 21,
  cities: ["delhi", "mumbai"],
}

describe("launch city list", () => {
  it("has seven Indian cities and defaults to Delhi, Mumbai and Bengaluru", () => {
    expect(INDIA_CITIES.map((city) => city.id)).toEqual(["delhi", "mumbai", "bengaluru", "hyderabad", "chennai", "kolkata", "pune"])
    expect(DEFAULT_CITY_IDS).toEqual(["delhi", "mumbai", "bengaluru"])
  })

  it("builds the approximate location sent to both providers", () => {
    expect(approximateLocation("hyderabad")).toEqual({
      type: "approximate", country: "IN", city: "Hyderabad", region: "Telangana", timezone: "Asia/Kolkata",
    })
    expect(() => approximateLocation("paris")).toThrow()
  })

  it("accepts 1 to 7 distinct known cities only", () => {
    expect(isValidCitySelection(["pune"])).toBe(true)
    expect(isValidCitySelection(INDIA_CITIES.map((city) => city.id))).toBe(true)
    for (const bad of [[], ["pune", "pune"], ["paris"], [1]]) expect(isValidCitySelection(bad)).toBe(false)
  })
})

describe("city planning", () => {
  it("creates one task per question x target x city with the city in the key", () => {
    const plan = createMeasurementPlan(request, [target])
    expect(plan.cities).toEqual(["delhi", "mumbai"])
    expect(plan.tasks.map((task) => [task.key, task.city])).toEqual([
      ['["run-1","t","q1",1,"delhi"]', "delhi"],
      ['["run-1","t","q1",1,"mumbai"]', "mumbai"],
    ])
  })

  it("counts cities against the task limit and rejects bad cities or a non-IN market", () => {
    expect(() => createMeasurementPlan({ ...request, maxTasks: 1 }, [target])).toThrow("Task limit exceeded")
    expect(() => createMeasurementPlan({ ...request, cities: ["delhi", "delhi"] }, [target])).toThrow()
    expect(() => createMeasurementPlan({ ...request, cities: [] }, [target])).toThrow()
    expect(() => createMeasurementPlan({ ...request, market: "US" }, [target])).toThrow("market IN")
  })

  it("keeps plans without cities unchanged", () => {
    const plan = createMeasurementPlan({ ...request, cities: undefined }, [target])
    expect(plan).not.toHaveProperty("cities")
    expect(plan.tasks).toEqual([{ key: '["run-1","t","q1",1]', targetKey: "t", questionId: "q1", questionText: "Fastest medicine delivery?", repetition: 1 }])
  })
})

describe("fake connector", () => {
  it("echoes the task city in the observation and answer", async () => {
    const env = { APP_FAKE_CONNECTORS: "true", NODE_ENV: "development" }
    const fake = TARGET_REGISTRY(env).find((item) => item.key === "fake-web")!
    const plan = createMeasurementPlan({ ...request, targetSelection: ["fake-web"] }, [fake])
    const observation = await connectorFor("fake-web", env)!.collect({ plan, target: plan.targets[0], task: plan.tasks[1] })
    expect(observation).toMatchObject({ city: "mumbai", answerText: expect.stringContaining("city: mumbai") })
  })
})

const brand = { id: "brand", name: "Acme", aliases: [] }
const competitors = [{ id: "c1", name: "Globex", aliases: [] }]

function obs(id: string, targetKey: string, city: string, answerText: string, urls: string[] = []): ObservationInput {
  return { taskId: id, targetKey, questionId: id, questionKind: "discovery", city, answerText, citations: urls.map((url) => ({ url, title: "" })) }
}

describe("city scoring", () => {
  const observations = [
    obs("1", "a", "delhi", "Acme is great.", ["https://delhi.example/x"]),
    obs("2", "a", "delhi", "Globex is great."),
    obs("3", "a", "delhi", "Globex wins."),
    obs("4", "a", "delhi", "Globex again."),
    obs("5", "a", "mumbai", "Acme leads.", ["https://mumbai.example/y"]),
    obs("6", "b", "delhi", "Acme from an unpublished target."),
  ]
  const result = scoreRun({
    plannedByTarget: { a: 5, b: 4 }, failedByTarget: { b: 3 }, unavailable: [], observations, brand, competitors,
    cities: ["delhi", "mumbai"],
  })

  it("scores each city over published targets only", () => {
    expect(result.overall.includedTargets).toEqual(["a"])
    expect(result.cities?.map((city) => [city.city, city.observed, city.brandInclusion])).toEqual([
      ["delhi", 4, { numerator: 1, denominator: 4, value: 0.25 }],
      ["mumbai", 1, { numerator: 1, denominator: 1, value: 1 }],
    ])
    expect(result.cities?.[0].competitorInclusion.c1.value).toBe(0.75)
    expect(result.cities?.[1].topDomains).toEqual([{ domain: "mumbai.example", count: 1 }])
  })

  it("keeps the pooled fraction and the equal-city mean as separate fields", () => {
    expect(result.overall.brandInclusion).toEqual({ numerator: 2, denominator: 5, value: 0.4 })
    expect(result.overall.cityMean).toBe(0.625)
  })

  it("gives no city mean when a planned city has no discovery answers, instead of dropping the city", () => {
    const missing = scoreRun({
      plannedByTarget: { a: 5 }, failedByTarget: {}, unavailable: [], observations: observations.slice(0, 5), brand,
      competitors, cities: ["delhi", "mumbai", "pune"],
    })
    expect(missing.overall.cityMean).toBeNull()
    expect(missing.overall.brandInclusion.value).toBe(0.4)
  })

  it("keeps the city on every evidence entry", () => {
    expect(result.evidence.map((entry) => entry.city)).toEqual(["delhi", "delhi", "delhi", "delhi", "mumbai", "delhi"])
  })

  it("omits city metrics for runs without cities", () => {
    const legacy = scoreRun({ plannedByTarget: { a: 1 }, failedByTarget: {}, unavailable: [], observations: [observations[0]], brand, competitors })
    expect(legacy).not.toHaveProperty("cities")
  })
})

describe("city study definitions", () => {
  const definition: StudyDefinition = {
    brand, competitors, questions: [{ id: "q1", text: "x", intentId: "q1", kind: "discovery" }],
    market: "IN", language: "en", repetitions: 1, targetKeys: ["t"], cities: ["delhi", "pune"],
  }

  it("parses cities only for market IN and valid selections", () => {
    expect(parseStudyDefinition(definition)?.cities).toEqual(["delhi", "pune"])
    expect(parseStudyDefinition({ ...definition, market: "US" })).toBeNull()
    expect(parseStudyDefinition({ ...definition, cities: ["delhi", "atlantis"] })).toBeNull()
    const legacy = { ...definition, cities: undefined }
    expect(parseStudyDefinition(legacy)).not.toHaveProperty("cities")
  })

  it("puts cities in the comparability key without changing keys of definitions without cities", () => {
    const targets = [{ key: "t", connectorId: "t", connectorVersion: "1" }]
    const key = comparabilityKey(definition, targets, SCORING_VERSION)
    expect(comparabilityKey({ ...definition, cities: ["pune", "delhi"] }, targets, SCORING_VERSION)).toBe(key)
    expect(comparabilityKey({ ...definition, cities: ["delhi"] }, targets, SCORING_VERSION)).not.toBe(key)
    const legacy = { ...definition, cities: undefined }
    expect(comparabilityKey(legacy, targets, SCORING_VERSION)).not.toBe(key)
  })
})
