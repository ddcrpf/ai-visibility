import { describe, expect, it } from "vitest"

import type {
  CollectionInput,
  MeasurementConnector,
  MeasurementObservation,
  MeasurementTarget,
} from "@/server/measurement/contracts"
import { ConnectorFailure } from "@/server/measurement/connector-error"
import { executeLocalPlan } from "@/server/measurement/local-harness"
import { createMeasurementPlan } from "@/server/measurement/planner"

const targets: MeasurementTarget[] = [
  {
    key: "openai-web-search",
    connectorId: "openai-responses",
    connectorVersion: "1",
    sourceClass: "provider-api",
    model: "openai-test-model",
    enabled: true,
    markets: ["US"],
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
]

function plan(selection: "all" | string[] = "all", questionCount = 1) {
  return createMeasurementPlan(
    {
      runId: "run-1",
      organizationId: "org-1",
      studyVersionId: "study-1",
      market: "US",
      language: "en",
      targetSelection: selection,
      questions: Array.from({ length: questionCount }, (_, index) => ({
        id: `q-${index + 1}`,
        text: `Question ${index + 1}`,
      })),
      repetitions: 1,
      maxTasks: 20,
    },
    targets,
  )
}

function observation(input: CollectionInput): MeasurementObservation {
  return {
    taskKey: input.task.key,
    targetKey: input.target.key,
    connectorId: input.target.connectorId,
    connectorVersion: input.target.connectorVersion,
    sourceClass: input.target.sourceClass,
    model: input.target.model,
    market: input.plan.market,
    language: input.plan.language,
    answerText: "The answer names the brand.",
    citations: [{ url: "https://example.com/source", title: "Source" }],
    usage: { inputTokens: 20, outputTokens: 30, searchCalls: 1 },
    providerRequestId: "provider-request-1",
    collectedAt: "2026-10-20T00:00:00.000Z",
  }
}

function connector(id: string, collect: MeasurementConnector["collect"]): MeasurementConnector {
  return { id, locationSupport: "city", collect }
}

describe("local measurement harness", () => {
  it("retains attributed observations from both selected providers", async () => {
    const result = await executeLocalPlan(plan(), [
      connector("openai-responses", async (input) => observation(input)),
      connector("anthropic-messages", async (input) => observation(input)),
    ])

    expect(result.status).toBe("completed")
    expect(result.tasks.map((task) => task.observation?.targetKey)).toEqual([
      "openai-web-search",
      "anthropic-web-search",
    ])
    expect(result.tasks.every((task) => task.observation?.sourceClass === "provider-api")).toBe(true)
  })

  it("keeps the successful target when another connector fails", async () => {
    const result = await executeLocalPlan(plan(), [
      connector("openai-responses", async (input) => observation(input)),
      connector("anthropic-messages", async () => {
        throw new Error("raw provider response and secret must not become status")
      }),
    ])

    expect(result.status).toBe("partial")
    expect(result.tasks.map((task) => task.status)).toEqual(["completed", "failed"])
    expect(result.tasks[1].errorCode).toBe("provider-error")
    expect(JSON.stringify(result)).not.toContain("raw provider response")
  })

  it("preserves a normalized rate-limit reason without exposing provider details", async () => {
    const result = await executeLocalPlan(plan(["openai-web-search"]), [
      connector("openai-responses", async () => {
        throw new ConnectorFailure("rate-limited", "private provider response")
      }),
    ])

    expect(result.tasks[0].errorCode).toBe("rate-limited")
    expect(JSON.stringify(result)).not.toContain("private provider response")
  })

  it("returns partial when a requested target is unavailable", async () => {
    const selectedPlan = createMeasurementPlan(
      {
        runId: "run-1",
        organizationId: "org-1",
        studyVersionId: "study-1",
        market: "US",
        language: "en",
        targetSelection: ["openai-web-search", "unregistered-target"],
        questions: [{ id: "q-1", text: "Question 1" }],
        repetitions: 1,
        maxTasks: 10,
      },
      targets,
    )
    const result = await executeLocalPlan(selectedPlan, [
      connector("openai-responses", async (input) => observation(input)),
    ])

    expect(result.status).toBe("partial")
    expect(result.unavailable).toEqual([{ key: "unregistered-target", reason: "unknown-target" }])
  })

  it("fails a task whose frozen connector is absent", async () => {
    const result = await executeLocalPlan(plan(["anthropic-web-search"]), [])

    expect(result.status).toBe("failed")
    expect(result.tasks[0]).toMatchObject({
      status: "failed",
      errorCode: "connector-unavailable",
    })
  })

  it("rejects a malformed or misattributed observation", async () => {
    const result = await executeLocalPlan(plan(["openai-web-search"]), [
      connector("openai-responses", async (input) => ({
        ...observation(input),
        targetKey: "anthropic-web-search",
        citations: [{ url: "javascript:alert(1)", title: "Bad" }],
      })),
    ])

    expect(result.status).toBe("failed")
    expect(result.tasks[0]).toMatchObject({ status: "failed", errorCode: "invalid-observation" })
    expect(result.tasks[0].observation).toBeUndefined()
  })

  it("never exceeds the configured in-flight task limit", async () => {
    let active = 0
    let highestActive = 0
    const slow = connector("openai-responses", async (input) => {
      active += 1
      highestActive = Math.max(highestActive, active)
      await new Promise((resolve) => setTimeout(resolve, 2))
      active -= 1
      return observation(input)
    })

    const result = await executeLocalPlan(plan(["openai-web-search"], 6), [slow], {
      maxConcurrency: 2,
    })

    expect(result.status).toBe("completed")
    expect(result.tasks).toHaveLength(6)
    expect(highestActive).toBe(2)
  })
})
