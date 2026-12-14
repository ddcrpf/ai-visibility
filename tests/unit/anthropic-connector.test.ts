import { describe, expect, it, vi } from "vitest"
import { ANTHROPIC_WEB_SEARCH_TOOL, createAnthropicConnector } from "@/server/measurement/connectors/anthropic"
import { CONNECTOR_LIMITS, dispatchMeasurementTask } from "@/server/measurement/worker/connector-dispatch"
import { TARGET_REGISTRY, connectorFor } from "@/server/measurement/targets"
import { ConnectorFailure } from "@/server/measurement/connector-error"
import type { CollectionInput, CollectionLimits, FrozenTarget, MeasurementPlan, MeasurementTask } from "@/server/measurement/contracts"
import type { LeasedMeasurementTask } from "@/server/measurement/worker/adapter"
import success from "../fixtures/providers/anthropic-success.json"
import emptyText from "../fixtures/providers/anthropic-empty-text.json"
import overloaded from "../fixtures/providers/anthropic-529.json"

const KEY = "test-key-not-real"
const target: FrozenTarget = { key: "anthropic-web-search", connectorId: "anthropic-web-search", connectorVersion: "anthropic-messages-v5", sourceClass: "provider-api", model: "model-x", enabled: true, markets: ["US"], languages: ["en"], supportsCitations: true }
const task: MeasurementTask = { key: "k", targetKey: target.key, questionId: "q", questionText: "Best CRM?", repetition: 1 }
const plan: MeasurementPlan = { runId: "r", organizationId: "o", studyVersionId: "s", market: "US", language: "en", targets: [target], unavailable: [], tasks: [task] }
const leased: LeasedMeasurementTask = { taskId: "id", organizationId: "o", runId: "r", targetKey: target.key, questionId: "q", input: {}, providerKey: target.key, leaseToken: "fence", attempts: 1, createdAt: "2026-10-25" }

function fakeFetch(status: number, body: unknown, headers: Record<string, string> = {}) {
  return vi.fn<typeof fetch>(async () =>
    new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers }))
}
const connectorWith = (fetchImpl: typeof fetch, timeoutMs?: number) =>
  createAnthropicConnector({ apiKey: KEY, model: "model-x", fetchImpl, timeoutMs })
const dispatch = (fetchImpl: typeof fetch, limits: CollectionLimits = CONNECTOR_LIMITS) =>
  dispatchMeasurementTask(leased, { target, plan, task, connector: connectorWith(fetchImpl), enabled: true, limits })
const asFetch = (f: ReturnType<typeof fakeFetch>): typeof fetch => f

describe("anthropic web-search connector", () => {
  it("sends the frozen plan's model even when the environment's model has changed", async () => {
    const f = fakeFetch(200, { ...success, model: "model-x-dated" })
    const connector = createAnthropicConnector({ apiKey: KEY, model: "current-env-model", fetchImpl: asFetch(f) })
    const outcome = await dispatchMeasurementTask(leased, { target, plan, task, connector, enabled: true })
    expect(JSON.parse(f.mock.calls[0][1]?.body as string).model).toBe("model-x")
    expect(outcome).toMatchObject({ ok: true, observation: { model: "model-x", returnedModel: "model-x-dated" } })
  })

  it("sends frozen ceilings as request options", async () => {
    const f = fakeFetch(200, success)
    await dispatch(asFetch(f), { ...CONNECTOR_LIMITS, maxOutputTokens: 777, maxSearchCalls: 2 })
    expect(f).toHaveBeenCalledTimes(1)
    const [url, init] = f.mock.calls[0]
    expect(url).toBe("https://api.anthropic.com/v1/messages")
    expect(init?.method).toBe("POST")
    const headers = init?.headers as Record<string, string>
    expect(headers["x-api-key"]).toBe(KEY)
    expect(headers["anthropic-version"]).toBe("2023-06-01")
    const body = JSON.parse(init?.body as string)
    expect(ANTHROPIC_WEB_SEARCH_TOOL).toBe("web_search_20250305")
    expect(body).toEqual({
      model: "model-x", max_tokens: 777, messages: [{ role: "user", content: "Best CRM?" }],
      // No city: the market's country still goes out, so the answer is for a buyer in that country.
      system: "The user is located in United States.",
      tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 2, user_location: { type: "approximate", country: "US" } }],
    })
    expect(body).not.toHaveProperty("stream")
  })

  it("sends the task's Indian city as the approximate user location and echoes it on the observation", async () => {
    const f = fakeFetch(200, success)
    const cityTask = { ...task, city: "bengaluru" }
    const cityPlan = { ...plan, market: "IN", cities: ["bengaluru"], tasks: [cityTask] }
    const outcome = await dispatchMeasurementTask({ ...leased, input: { city: "bengaluru" } }, {
      target, plan: cityPlan, task: cityTask, connector: connectorWith(asFetch(f)), enabled: true,
      limits: { ...CONNECTOR_LIMITS, maxSearchCalls: 2 },
    })
    const body = JSON.parse(f.mock.calls[0][1]?.body as string)
    expect(body.tools).toEqual([{
      type: "web_search_20250305", name: "web_search", max_uses: 2,
      user_location: { type: "approximate", country: "IN", city: "Bengaluru", region: "Karnataka", timezone: "Asia/Kolkata" },
    }])
    expect(body.system).toBe("The user is located in Bengaluru, Karnataka, India.")
    expect(outcome).toMatchObject({ ok: true, observation: { market: "IN", city: "bengaluru" } })
  })

  it("refuses a leased task whose city differs from the planned task", async () => {
    const f = fakeFetch(200, success)
    const cityTask = { ...task, city: "delhi" }
    const outcome = await dispatchMeasurementTask({ ...leased, input: { city: "mumbai" } }, {
      target, plan: { ...plan, market: "IN", tasks: [cityTask] }, task: cityTask, connector: connectorWith(asFetch(f)), enabled: true,
    })
    expect(outcome).toMatchObject({ ok: false, errorCode: "policy-denied" })
    expect(f).not.toHaveBeenCalled()
  })

  it.each(["max_tokens", "pause_turn"])("fails a %s answer as incomplete, keeping its usage, instead of scoring it", async (stopReason) => {
    const outcome = await dispatch(asFetch(fakeFetch(200, { ...success, stop_reason: stopReason })))
    expect(outcome).toMatchObject({ ok: false, errorCode: "budget-exhausted", usage: { requests: 1 } })
    expect(outcome.ok ? 0 : outcome.usage?.outputTokens).toBeGreaterThan(0)
  })

  it("maps answer, deduplicated citations, search calls and usage", async () => {
    const outcome = await dispatch(asFetch(fakeFetch(200, success, { "request-id": "req_abc" })))
    expect(outcome).toMatchObject({
      ok: true,
      observation: {
        taskKey: "k", targetKey: target.key, connectorVersion: "anthropic-messages-v5", model: "model-x",
        market: "US", language: "en", answerText: "I will search.Acme leads the category. Beta follows.",
        citations: [
          { url: "https://example.com/a", title: "Source A" },
          { url: "https://example.com/b", title: "Source B" },
        ],
        usage: { inputTokens: 120, outputTokens: 80, searchCalls: 2 }, providerRequestId: "req_abc",
      },
      usage: { requests: 1, inputTokens: 120, outputTokens: 80, searchCalls: 2 },
    })
  })

  it("records inline markdown links as citations when the answer has no citation blocks", async () => {
    const body = {
      content: [{ type: "text", text: "Zepto Pharmacy delivers in 10 minutes ([BW Disrupt](https://www.bwdisrupt.com/zepto?utm_source=x))." }],
      usage: { input_tokens: 1, output_tokens: 1 },
    }
    const outcome = await dispatch(asFetch(fakeFetch(200, body)))
    expect(outcome).toMatchObject({
      ok: true, observation: { citations: [{ url: "https://www.bwdisrupt.com/zepto", title: "BW Disrupt" }] },
    })
  })

  it("defaults missing usage to zero and a missing citation title to empty", async () => {
    const body = { content: [{ type: "text", text: "Hi", citations: [{ type: "web_search_result_location", url: "https://example.com/n" }] }] }
    const outcome = await dispatch(asFetch(fakeFetch(200, body)))
    expect(outcome).toMatchObject({
      ok: true,
      observation: { citations: [{ url: "https://example.com/n", title: "" }], usage: { inputTokens: 0, outputTokens: 0, searchCalls: 0 } },
    })
  })

  it("uses a null provider request id when the header is absent", async () => {
    const outcome = await dispatch(asFetch(fakeFetch(200, success)))
    expect(outcome).toMatchObject({ ok: true, observation: { providerRequestId: null } })
  })

  it("empty answer yields usage-bearing invalid observation via dispatcher", async () => {
    const outcome = await dispatch(asFetch(fakeFetch(200, emptyText)))
    expect(outcome).toMatchObject({
      ok: false, errorCode: "invalid-observation",
      usage: { requests: 1, inputTokens: 50, outputTokens: 0, searchCalls: 1 },
    })
  })

  it("maps 401/403/429/529/500 to authentication/policy-denied/rate-limited/rate-limited/provider-error", async () => {
    const cases: Array<[number, unknown, string]> = [
      [401, {}, "authentication"], [403, {}, "policy-denied"], [429, {}, "rate-limited"], [529, overloaded, "rate-limited"], [500, {}, "provider-error"],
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

describe("anthropic target registration", () => {
  const env = { ANTHROPIC_API_KEY: KEY, APP_ANTHROPIC_MODEL: "model-x", NODE_ENV: "development", APP_ENABLE_PROVIDER_CONNECTORS: "true" }
  const find = (e: Record<string, string>) => TARGET_REGISTRY(e).find((t) => t.key === "anthropic-web-search")

  it("enables the target only when key and model are configured and the kill switch is on", () => {
    expect(find(env)).toMatchObject({
      enabled: true, model: "model-x", connectorVersion: "anthropic-messages-v5", sourceClass: "provider-api",
      markets: ["US", "IN", "DE", "GB"], languages: ["en", "hi", "de", "es"], supportsCitations: true,
    })
    expect(find({ ...env, ANTHROPIC_API_KEY: "" })?.enabled).toBe(false)
    expect(find({ NODE_ENV: "development", ANTHROPIC_API_KEY: KEY })?.enabled).toBe(false)
    expect(find({ ...env, APP_ENABLE_PROVIDER_CONNECTORS: "false" })?.enabled).toBe(false)
    expect(find({ ...env, NODE_ENV: "test" })?.enabled).toBe(false)
    expect(connectorFor("anthropic-web-search", env)?.id).toBe("anthropic-web-search")
    expect(connectorFor("anthropic-web-search", {})).toBeNull()
  })
})
