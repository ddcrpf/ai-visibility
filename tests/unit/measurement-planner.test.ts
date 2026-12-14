import { describe, expect, it } from "vitest"

import { createMeasurementPlan } from "@/server/measurement/planner"
import type { MeasurementTarget, PlanRequest } from "@/server/measurement/contracts"

const targets: MeasurementTarget[] = [
  {
    key: "openai-web-search",
    connectorId: "openai-responses",
    connectorVersion: "1",
    sourceClass: "provider-api",
    model: "openai-test-model",
    enabled: true,
    markets: ["US", "IN"],
    languages: ["en"],
    supportsCitations: true,
  },
  {
    key: "anthropic-web-search",
    connectorId: "anthropic-messages",
    connectorVersion: "1",
    sourceClass: "provider-api",
    model: "anthropic-test-model",
    enabled: true,
    markets: ["US"],
    languages: ["en"],
    supportsCitations: true,
  },
  {
    key: "licensed-feed",
    connectorId: "licensed-feed",
    connectorVersion: "1",
    sourceClass: "licensed-feed",
    model: null,
    enabled: false,
    markets: ["US"],
    languages: ["en"],
    supportsCitations: true,
  },
]

const request: PlanRequest = {
  runId: "run-1",
  organizationId: "org-1",
  studyVersionId: "study-1",
  market: "US",
  language: "en",
  targetSelection: ["openai-web-search"],
  questions: [{ id: "q-1", text: "Which tools help with research?" }],
  repetitions: 1,
  maxTasks: 10,
}

describe("measurement planning", () => {
  it("freezes a single target and creates a deterministic task", () => {
    const plan = createMeasurementPlan(request, targets)

    expect(plan.targets.map((target) => target.key)).toEqual(["openai-web-search"])
    expect(plan.tasks).toEqual([
      {
        key: '["run-1","openai-web-search","q-1",1]',
        targetKey: "openai-web-search",
        questionId: "q-1",
        questionText: "Which tools help with research?",
        repetition: 1,
      },
    ])
    expect(plan.unavailable).toEqual([])
  })

  it("resolves all eligible targets once and preserves the connector version", () => {
    const registry = structuredClone(targets)
    const plan = createMeasurementPlan({ ...request, targetSelection: "all" }, registry)
    registry[0].connectorVersion = "2"
    registry[1].enabled = false

    expect(plan.targets.map((target) => [target.key, target.connectorVersion])).toEqual([
      ["openai-web-search", "1"],
      ["anthropic-web-search", "1"],
    ])
    expect(plan.tasks).toHaveLength(2)
  })

  it("keeps unavailable selections visible without duplicating paid tasks", () => {
    const plan = createMeasurementPlan(
      {
        ...request,
        market: "IN",
        targetSelection: [
          "openai-web-search",
          "openai-web-search",
          "anthropic-web-search",
          "licensed-feed",
          "unknown-target",
        ],
      },
      targets,
    )

    expect(plan.tasks).toHaveLength(1)
    expect(plan.unavailable).toEqual([
      { key: "anthropic-web-search", reason: "unsupported-market" },
      { key: "licensed-feed", reason: "disabled" },
      { key: "unknown-target", reason: "unknown-target" },
    ])
  })

  it("marks an unsupported language unavailable", () => {
    const plan = createMeasurementPlan({ ...request, language: "hi" }, targets)

    expect(plan.tasks).toEqual([])
    expect(plan.unavailable).toEqual([
      { key: "openai-web-search", reason: "unsupported-language" },
    ])
  })

  it("rejects work above the fixed task ceiling", () => {
    expect(() =>
      createMeasurementPlan(
        { ...request, targetSelection: "all", repetitions: 2, maxTasks: 3 },
        targets,
      ),
    ).toThrow("Task limit exceeded")
  })

  it("rejects an empty or duplicated question set", () => {
    expect(() => createMeasurementPlan({ ...request, questions: [] }, targets)).toThrow(
      "At least one question is required",
    )
    expect(() =>
      createMeasurementPlan(
        { ...request, questions: [request.questions[0], request.questions[0]] },
        targets,
      ),
    ).toThrow("Question IDs must be unique")
  })
})
