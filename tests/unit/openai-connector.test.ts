import { describe, expect, it, vi } from "vitest"
import { createOpenAIConnector } from "@/server/measurement/connectors/openai"
import { CONNECTOR_LIMITS, dispatchMeasurementTask } from "@/server/measurement/worker/connector-dispatch"
import { TARGET_REGISTRY, connectorFor } from "@/server/measurement/targets"
import { ConnectorFailure } from "@/server/measurement/connector-error"
import type { CollectionInput, CollectionLimits, FrozenTarget, MeasurementPlan, MeasurementTask } from "@/server/measurement/contracts"
import type { LeasedMeasurementTask } from "@/server/measurement/worker/adapter"
import success from "../fixtures/providers/openai-success.json"
import emptyText from "../fixtures/providers/openai-empty-text.json"
import rateLimited from "../fixtures/providers/openai-429.json"

const KEY = "test-key-not-real"
const target: FrozenTarget = { key: "openai-web-search", connectorId: "openai-web-search", connectorVersion: "openai-responses-v4", sourceClass: "provider-api", model: "model-x", enabled: true, markets: ["US"], languages: ["en"], supportsCitations: true }
const task: MeasurementTask = { key: "k", targetKey: target.key, questionId: "q", questionText: "Best CRM?", repetition: 1 }
const plan: MeasurementPlan = { runId: "r", organizationId: "o", studyVersionId: "s", market: "US", language: "en", targets: [target], unavailable: [], tasks: [task] }
const leased: LeasedMeasurementTask = { taskId: "id", organizationId: "o", runId: "r", targetKey: target.key, questionId: "q", input: {}, providerKey: target.key, leaseToken: "fence", attempts: 1, createdAt: "2026-10-25" }

function fakeFetch(status: number, body: unknown, headers: Record<string, string> = {}) {
  return vi.fn<typeof fetch>(async () =>
    new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers }))
}
const connectorWith = (fetchImpl: typeof fetch, timeoutMs?: number) =>
  createOpenAIConnector({ apiKey: KEY, model: "model-x", fetchImpl, timeoutMs })
const dispatch = (fetchImpl: typeof fetch, limits: CollectionLimits = CONNECTOR_LIMITS) =>
  dispatchMeasurementTask(leased, { target, plan, task, connector: connectorWith(fetchImpl), enabled: true, limits })
const asFetch = (f: ReturnType<typeof fakeFetch>): typeof fetch => f

describe("openai web-search connector", () => {
  it("does not count a search the tool-call limit stopped before it ran", async () => {
    const stopped = { type: "web_search_call", status: "searching", action: { type: "search" } }
    const outcome = await dispatch(asFetch(fakeFetch(200, { ...success, output: [...success.output, stopped] })))
    expect(outcome).toMatchObject({ ok: true, observation: { usage: { searchCalls: 2 } } })
  })

  it("sends the frozen plan's model even when the environment's model has changed", async () => {
    const f = fakeFetch(200, { ...success, model: "model-x-dated" })
    const connector = createOpenAIConnector({ apiKey: KEY, model: "current-env-model", fetchImpl: asFetch(f) })
    const outcome = await dispatchMeasurementTask(leased, { target, plan, task, connector, enabled: true })
    expect(JSON.parse(f.mock.calls[0][1]?.body as string).model).toBe("model-x")
    expect(outcome).toMatchObject({ ok: true, observation: { model: "model-x", returnedModel: "model-x-dated" } })
  })

  it("sends frozen ceilings as request options", async () => {
    const f = fakeFetch(200, success)
    await dispatch(asFetch(f), { ...CONNECTOR_LIMITS, maxOutputTokens: 777, maxSearchCalls: 2 })
    expect(f).toHaveBeenCalledTimes(1)
    const [url, init] = f.mock.calls[0]
    expect(url).toBe("https://api.openai.com/v1/responses")
    expect(init?.method).toBe("POST")
    expect((init?.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`)
    const body = JSON.parse(init?.body as string)
    expect(body).toEqual({
      model: "model-x", input: "Best CRM?", tools: [{ type: "web_search", user_location: { type: "approximate", country: "US" } }],
      max_output_tokens: 777, max_tool_calls: 2, store: false,
    })
    expect(body).not.toHaveProperty("stream")
  })

  it("sends the task's Indian city as the approximate user location and echoes it on the observation", async () => {
    const f = fakeFetch(200, success)
    const cityTask = { ...task, city: "mumbai" }
    const cityPlan = { ...plan, market: "IN", cities: ["mumbai"], tasks: [cityTask] }
    const outcome = await dispatchMeasurementTask({ ...leased, input: { city: "mumbai" } }, {
      target, plan: cityPlan, task: cityTask, connector: connectorWith(asFetch(f)), enabled: true,
    })
    const body = JSON.parse(f.mock.calls[0][1]?.body as string)
    expect(body.tools).toEqual([{
      type: "web_search",
      user_location: { type: "approximate", country: "IN", city: "Mumbai", region: "Maharashtra", timezone: "Asia/Kolkata" },
    }])
    expect(outcome).toMatchObject({ ok: true, observation: { market: "IN", city: "mumbai" } })
  })

  it("rejects an observation whose city does not match the task", async () => {
    const cityTask = { ...task, city: "mumbai" }
    const cityPlan = { ...plan, market: "IN" }
    const real = connectorWith(asFetch(fakeFetch(200, success)))
    const lying = { id: real.id, locationSupport: real.locationSupport, collect: async (input: CollectionInput) => ({ ...(await real.collect(input) as object), city: "delhi" }) }
    const outcome = await dispatchMeasurementTask({ ...leased, input: { city: "mumbai" } }, {
      target, plan: cityPlan, task: cityTask, connector: lying, enabled: true,
    })
    expect(outcome).toMatchObject({ ok: false, errorCode: "invalid-observation" })
  })

  it("maps answer, deduplicated citations, search calls and usage", async () => {
    const outcome = await dispatch(asFetch(fakeFetch(200, success, { "x-request-id": "req_abc" })))
    expect(outcome).toMatchObject({
      ok: true,
      observation: {
        taskKey: "k", targetKey: target.key, connectorVersion: "openai-responses-v4", model: "model-x",
        market: "US", language: "en", answerText: "Acme leads the category. Beta follows.",
        citations: [
          { url: "https://example.com/a", title: "Source A" },
          { url: "https://example.com/b", title: "Source B" },
        ],
        usage: { inputTokens: 120, outputTokens: 80, searchCalls: 2 }, providerRequestId: "req_abc",
      },
      usage: { requests: 1, inputTokens: 120, outputTokens: 80, searchCalls: 2 },
    })
  })

  it("uses a null provider request id when the header is absent", async () => {
    const outcome = await dispatch(asFetch(fakeFetch(200, success)))
    expect(outcome).toMatchObject({ ok: true, observation: { providerRequestId: null } })
  })

  it("fails an incomplete response, keeping its usage, instead of scoring it", async () => {
    const cut = { ...success, status: "incomplete", incomplete_details: { reason: "max_output_tokens" } }
    const outcome = await dispatch(asFetch(fakeFetch(200, cut)))
    expect(outcome).toMatchObject({ ok: false, errorCode: "budget-exhausted", usage: { requests: 1 } })
    expect(outcome.ok ? 0 : outcome.usage?.outputTokens).toBeGreaterThan(0)
  })

  it("empty answer yields usage-bearing invalid observation via dispatcher", async () => {
    const outcome = await dispatch(asFetch(fakeFetch(200, emptyText)))
    expect(outcome).toMatchObject({
      ok: false, errorCode: "invalid-observation",
      usage: { requests: 1, inputTokens: 50, outputTokens: 0, searchCalls: 1 },
    })
  })

  it("maps 401/403/429/500 to authentication/policy-denied/rate-limited/provider-error", async () => {
    const cases: Array<[number, unknown, string]> = [
      [401, {}, "authentication"], [403, {}, "policy-denied"], [429, rateLimited, "rate-limited"], [500, {}, "provider-error"],
    ]
    for (const [status, body, errorCode] of cases) {
      const outcome = await dispatch(asFetch(fakeFetch(status, body)))
      expect(outcome, String(status)).toMatchObject({ ok: false, errorCode, usage: { requests: 1 } })
    }
  })

  it("maps an aborted request to timeout and a non-JSON body to provider-error", async () => {
    const hang = vi.fn<typeof fetch>((_url, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))
      }))
    const slow = await dispatchMeasurementTask(leased, {
      target, plan, task, connector: connectorWith(hang, 5), enabled: true,
    })
    expect(slow).toMatchObject({ ok: false, errorCode: "timeout" })
    const bad = await dispatch(asFetch(fakeFetch(200, "<html>nope</html>")))
    expect(bad).toMatchObject({ ok: false, errorCode: "provider-error" })
  })

  it("does not send a request when the budget refuses", async () => {
    const f = fakeFetch(200, success)
    const outcome = await dispatch(asFetch(f), { ...CONNECTOR_LIMITS, maxRequests: 0 })
    expect(outcome).toMatchObject({ ok: false, errorCode: "budget-exhausted" })
    expect(f).not.toHaveBeenCalled()
  })

  it("refuses to run without a budget", async () => {
    const f = fakeFetch(200, success)
    const input: CollectionInput = { plan, target, task }
    await expect(connectorWith(asFetch(f)).collect(input)).rejects.toEqual(expect.any(ConnectorFailure))
    expect(f).not.toHaveBeenCalled()
  })

  it("never logs or returns the API key", async () => {
    const outcome = await dispatch(asFetch(fakeFetch(200, success)))
    expect(JSON.stringify(outcome)).not.toContain(KEY)
    const failed = await dispatch(asFetch(fakeFetch(401, {})))
    expect(JSON.stringify(failed)).not.toContain(KEY)
  })
})

describe("openai target registration", () => {
  const env = { OPENAI_API_KEY: KEY, APP_OPENAI_MODEL: "model-x", NODE_ENV: "development", APP_ENABLE_PROVIDER_CONNECTORS: "true" }
  const find = (e: Record<string, string>) => TARGET_REGISTRY(e).find((t) => t.key === "openai-web-search")

  it("enables the target only when key and model are configured and the kill switch is on", () => {
    expect(find(env)).toMatchObject({
      enabled: true, model: "model-x", connectorVersion: "openai-responses-v4", sourceClass: "provider-api",
      markets: ["US", "IN", "DE", "GB"], languages: ["en", "hi", "de", "es"], supportsCitations: true,
    })
    expect(find({ ...env, OPENAI_API_KEY: "" })?.enabled).toBe(false)
    expect(find({ NODE_ENV: "development", OPENAI_API_KEY: KEY })?.enabled).toBe(false)
    expect(find({ ...env, APP_ENABLE_PROVIDER_CONNECTORS: "false" })?.enabled).toBe(false)
    expect(find({ ...env, NODE_ENV: "test" })?.enabled).toBe(false)
    expect(connectorFor("openai-web-search", env)?.id).toBe("openai-web-search")
    expect(connectorFor("openai-web-search", {})).toBeNull()
  })
})
