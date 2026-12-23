import { afterEach, describe, expect, it, vi } from "vitest"
import {
  CONNECTOR_LIMITS, classifyConnectorFailure, connectorsEnabled, createConnectorDispatcher, dispatchMeasurementTask, fakeTargetEnabled,
} from "@/server/measurement/worker/connector-dispatch"
import { ConnectorFailure } from "@/server/measurement/connector-error"
import type { CollectionInput, CollectionLimits, FrozenTarget, MeasurementConnector, MeasurementPlan, MeasurementTask } from "@/server/measurement/contracts"
import type { LeasedMeasurementTask } from "@/server/measurement/worker/adapter"

const target: FrozenTarget = { key: "p", connectorId: "p", connectorVersion: "1", sourceClass: "provider-api", model: "m", enabled: true, markets: ["US"], languages: ["en"], supportsCitations: true }
const task: MeasurementTask = { key: "k", targetKey: "p", questionId: "q", questionText: "question", repetition: 1 }
const plan: MeasurementPlan = { runId: "r", organizationId: "o", studyVersionId: "s", market: "US", language: "en", targets: [target], unavailable: [], tasks: [task] }
const leased: LeasedMeasurementTask = { taskId: "id", organizationId: "o", runId: "r", targetKey: "p", questionId: "q", input: {}, providerKey: "p", leaseToken: "fence", attempts: 1, createdAt: "2026-10-25" }
const observation = { taskKey: "k", targetKey: "p", connectorId: "p", connectorVersion: "1", sourceClass: "provider-api", model: "m", market: "US", language: "en", answerText: "answer", citations: [], usage: { inputTokens: 2, outputTokens: 3, searchCalls: 1 }, providerRequestId: "req", collectedAt: "2026-10-25T00:00:00Z" }
const limits = (overrides: Partial<CollectionLimits> = {}): CollectionLimits => ({ ...CONNECTOR_LIMITS, ...overrides })

/** Fake transport-backed connector: sends `requests` provider calls, each admitted first, and captures outgoing options. */
function fakeConnector(spec: { requests?: number; searchCalls?: number; outputTokens?: number; failAfter?: ConnectorFailure }) {
  const sent: Array<{ max_output_tokens: number; max_tool_calls: number }> = []
  const collect = vi.fn(async ({ budget }: CollectionInput) => {
    if (!budget) throw new Error("budget missing")
    for (let i = 0; i < (spec.requests ?? 1); i += 1) {
      budget.admitRequest()
      sent.push({ max_output_tokens: budget.limits.maxOutputTokens, max_tool_calls: budget.limits.maxSearchCalls })
      budget.recordUsage({ inputTokens: 2, outputTokens: spec.outputTokens ?? 3, searchCalls: spec.searchCalls ?? 1 })
    }
    if (spec.failAfter) throw spec.failAfter
    return { ...observation, usage: { inputTokens: 2, outputTokens: spec.outputTokens ?? 3, searchCalls: spec.searchCalls ?? 1 } }
  })
  return { connector: { id: "p", locationSupport: "city" as const, collect }, sent, collect }
}
const run = (connector: MeasurementConnector, l = limits(), attempts = 1) =>
  dispatchMeasurementTask({ ...leased, attempts }, { target, plan, task, connector, enabled: true, limits: l })

afterEach(() => vi.unstubAllEnvs())

describe("local fake target", () => {
  it("is dispatched with APP_FAKE_CONNECTORS alone, outside production, and only for the fake-web target", () => {
    expect(fakeTargetEnabled("fake-web", { APP_FAKE_CONNECTORS: "true", NODE_ENV: "development" })).toBe(true)
    expect(fakeTargetEnabled("fake-web", { APP_FAKE_CONNECTORS: "true", NODE_ENV: "production" })).toBe(false)
    expect(fakeTargetEnabled("fake-web", { NODE_ENV: "development" })).toBe(false)
    expect(fakeTargetEnabled("openai-web-search", { APP_FAKE_CONNECTORS: "true", NODE_ENV: "development" })).toBe(false)
  })

  it("runs fake-web without the provider kill switch but still blocks a real target", async () => {
    vi.stubEnv("NODE_ENV", "development")
    vi.stubEnv("APP_FAKE_CONNECTORS", "true")
    vi.stubEnv("APP_ENABLE_PROVIDER_CONNECTORS", "false")
    const fake = { ...target, key: "fake-web" }
    const fakeTask = { ...task, targetKey: "fake-web" }
    const fakePlan = { ...plan, targets: [fake], tasks: [fakeTask] }
    const fakeLeased = { ...leased, targetKey: "fake-web" }
    const { connector, collect } = fakeConnector({})
    await expect(dispatchMeasurementTask(fakeLeased, { target: fake, plan: fakePlan, task: fakeTask, connector })).resolves.toMatchObject({ ok: false, errorCode: "invalid-observation" })
    expect(collect).toHaveBeenCalledTimes(1)
    const real = fakeConnector({})
    await expect(dispatchMeasurementTask(leased, { target, plan, task, connector: real.connector })).resolves.toMatchObject({ ok: false, errorCode: "connector-unavailable" })
    expect(real.collect).not.toHaveBeenCalled()
  })
})

describe("connector worker boundary", () => {
  it("keeps provider connectors disabled in tests and unless explicitly enabled", async () => {
    expect(connectorsEnabled({ NODE_ENV: "test", APP_ENABLE_PROVIDER_CONNECTORS: "true" })).toBe(false)
    expect(connectorsEnabled({ NODE_ENV: "development" })).toBe(false)
    expect(connectorsEnabled({ NODE_ENV: "development", APP_ENABLE_PROVIDER_CONNECTORS: "true" })).toBe(true)
    const { connector, collect } = fakeConnector({})
    await expect(dispatchMeasurementTask(leased, { target, plan, task, connector })).resolves.toMatchObject({ ok: false, errorCode: "connector-unavailable" })
    expect(collect).not.toHaveBeenCalled()
  })

  it("passes frozen ceilings into the connector before any provider request", async () => {
    const { connector, sent } = fakeConnector({})
    const outcome = await run(connector, limits({ maxOutputTokens: 1234, maxSearchCalls: 2 }))
    expect(sent).toEqual([{ max_output_tokens: 1234, max_tool_calls: 2 }])
    expect(outcome).toMatchObject({
      ok: true, observation: { answerText: "answer" },
      usage: { requests: 1, inputTokens: 2, outputTokens: 3, searchCalls: 1 },
      provenance: { providerRequestId: "req", limits: { version: "connector-limits-v1", maxOutputTokens: 1234 } },
    })
  })

  it("keeps the provider request id when a completed response exceeds the output ceiling", async () => {
    const { connector } = fakeConnector({ outputTokens: 900 })
    await expect(run(connector, limits({ maxOutputTokens: 800 }))).resolves.toMatchObject({
      ok: false, errorCode: "budget-exhausted", usage: { outputTokens: 900 }, provenance: { providerRequestId: "req" },
    })
  })

  it("bounds provider requests at zero, boundary and boundary+1, retaining usage of admitted requests", async () => {
    const zero = fakeConnector({})
    await expect(run(zero.connector, limits({ maxRequests: 0 }))).resolves.toMatchObject({ ok: false, errorCode: "budget-exhausted" })
    expect(zero.collect).not.toHaveBeenCalled()

    const boundary = fakeConnector({ requests: 2 })
    await expect(run(boundary.connector, limits({ maxRequests: 2 }))).resolves.toMatchObject({ ok: true, usage: { requests: 2 } })
    expect(boundary.sent).toHaveLength(2)

    const over = fakeConnector({ requests: 3 })
    await expect(run(over.connector, limits({ maxRequests: 2 }))).resolves.toEqual(expect.objectContaining({
      ok: false, errorCode: "budget-exhausted", usage: { requests: 2, inputTokens: 4, outputTokens: 6, searchCalls: 2 },
    }))
    expect(over.sent).toHaveLength(2)
  })

  it("enforces search and output ceilings at zero, boundary and boundary+1 without discarding usage", async () => {
    for (const [field, key] of [["searchCalls", "maxSearchCalls"], ["outputTokens", "maxOutputTokens"]] as const) {
      for (const [ceiling, used, ok] of [[0, 0, true], [0, 1, false], [5, 5, true], [5, 6, false]] as const) {
        const { connector } = fakeConnector({ [field]: used })
        const outcome = await run(connector, limits({ [key]: ceiling }))
        expect(outcome, `${field} ${used}/${ceiling}`).toMatchObject(ok
          ? { ok: true }
          : { ok: false, errorCode: "budget-exhausted", usage: { [field]: used } })
      }
    }
  })

  it("admits retries up to the ceiling and refuses the next attempt before calling the provider", async () => {
    for (const [maxRetries, attempts, admitted] of [[0, 1, true], [0, 2, false], [2, 3, true], [2, 4, false]] as const) {
      const { connector, collect } = fakeConnector({})
      const outcome = await run(connector, limits({ maxRetries }), attempts)
      expect(outcome.ok, `retries ${maxRetries} attempt ${attempts}`).toBe(admitted)
      expect(collect).toHaveBeenCalledTimes(admitted ? 1 : 0)
    }
  })

  it("retains usage of failed provider work and classifies transient versus permanent errors", async () => {
    const transient = fakeConnector({ failAfter: new ConnectorFailure("rate-limited") })
    await expect(run(transient.connector)).resolves.toMatchObject({ ok: false, errorCode: "rate-limited", usage: { requests: 1, inputTokens: 2 } })
    const permanent = fakeConnector({ failAfter: new ConnectorFailure("authentication") })
    await expect(run(permanent.connector)).resolves.toMatchObject({ ok: false, errorCode: "authentication", usage: { requests: 1 } })
    expect(classifyConnectorFailure(new ConnectorFailure("authentication"))).toEqual({ errorCode: "authentication", retry: false })
    expect(classifyConnectorFailure(new ConnectorFailure("timeout"))).toEqual({ errorCode: "timeout", retry: true })
    expect(classifyConnectorFailure(new Error("socket"))).toEqual({ errorCode: "provider-error", retry: true })
  })

  it("rejects connectors that bypass admission and invalid observations, keeping usage", async () => {
    const bypass = { id: "p", locationSupport: "city" as const, collect: vi.fn().mockResolvedValue(observation) }
    await expect(run(bypass)).resolves.toMatchObject({ ok: false, errorCode: "policy-denied", usage: { requests: 0, outputTokens: 3 } })
    const invalid = { id: "p", locationSupport: "city" as const, collect: vi.fn(async ({ budget }: CollectionInput) => { budget?.admitRequest(); return { ...observation, answerText: "" } }) }
    await expect(run(invalid)).resolves.toMatchObject({ ok: false, errorCode: "invalid-observation", usage: { requests: 1 } })
  })

  it("bridges the durable worker dispatcher to the validated domain connector", async () => {
    const { connector, collect } = fakeConnector({})
    const dispatch = createConnectorDispatcher(async () => ({ target, plan, task, connector }), true)
    await expect(dispatch(leased)).resolves.toMatchObject({ ok: true, observation: { providerRequestId: "req" } })
    expect(collect).toHaveBeenCalledTimes(1)
  })
})
