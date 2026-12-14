import { describe, expect, it, vi } from "vitest"
import { createTelemetry, noopTelemetry, type AttemptEvent } from "@/server/telemetry/telemetry"
import type { WorkerRpcClient } from "@/server/measurement/worker/adapter"
import { dispatchClaimedBatch } from "@/server/measurement/worker/adapter"
import { createTelemetryHooks } from "@/server/measurement/worker/telemetry-hooks"
import { runWorkerTick } from "@/server/measurement/worker/runner"

const ENV = { LANGFUSE_PUBLIC_KEY: "pk-test", LANGFUSE_SECRET_KEY: "sk-test", LANGFUSE_BASE_URL: "https://lf.example" }

const event: AttemptEvent = {
  runId: "run-1", organizationId: "org-1", taskId: "task-1", attempt: 1, targetKey: "openai-web",
  model: "gpt-x", status: "completed", errorCode: null, durationMs: 42,
  usage: { requests: 1, inputTokens: 10, outputTokens: 20, searchCalls: 2 }, providerRequestId: "req_abc",
}

describe("langfuse telemetry", () => {
  it("posts trace and generation with opaque ids only", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 207 }))
    const telemetry = createTelemetry(ENV, fetchImpl as unknown as typeof fetch)
    telemetry.attempt(event)
    telemetry.attempt({ ...event, taskId: "task-2" })
    await telemetry.flush()
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("https://lf.example/api/public/ingestion")
    expect((init.headers as Record<string, string>).Authorization).toBe(`Basic ${Buffer.from("pk-test:sk-test").toString("base64")}`)
    const body = String(init.body)
    const batch = JSON.parse(body).batch as { type: string; body: Record<string, unknown> }[]
    expect(batch.filter((item) => item.type === "trace-create")).toHaveLength(1)
    expect(batch.filter((item) => item.type === "generation-create")).toHaveLength(2)
    expect(body).toContain("run-1")
    expect(body).toContain("req_abc")
    for (const secret of ["What is the best CRM?", "Acme answer text", "https://cite.example/page", "AcmeBrand", "sk-test"]) {
      expect(body).not.toContain(secret)
    }
  })

  it("noop when keys missing", async () => {
    const fetchImpl = vi.fn()
    const telemetry = createTelemetry({ LANGFUSE_PUBLIC_KEY: "pk" }, fetchImpl as unknown as typeof fetch)
    expect(telemetry).toBe(noopTelemetry)
    telemetry.attempt(event)
    await telemetry.flush()
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it("flush failure does not throw", async () => {
    const telemetry = createTelemetry(ENV, vi.fn(async () => { throw new Error("network down") }) as unknown as typeof fetch)
    telemetry.attempt(event)
    await expect(telemetry.flush()).resolves.toBeUndefined()
  })
})

function claimRow(taskId: string) {
  return {
    task_id: taskId, organization_id: "org-1", run_id: "run-1", target_key: "fake-web", question_id: "q1",
    input: { question: "What is the best CRM?" }, provider_key: "fake-web", lease_token: `lease-${taskId}`, attempts: 1,
    lease_expires_at: "2026-11-01T00:01:00Z", created_at: "2026-11-01T00:00:00Z",
  }
}

describe("runner telemetry", () => {
  it("emits one attempt event per settled task with status fenced when settlement returns false", async () => {
    const rpc: WorkerRpcClient = {
      rpc: vi.fn(async (name: string, args: Record<string, unknown>) => {
        if (name === "claim_measurement_tasks") return { data: [claimRow("t1"), claimRow("t2")], error: null }
        if (name === "settle_measurement_attempt") return { data: args.p_task_id === "t1", error: null }
        return { data: [{}], error: null }
      }),
    }
    const attempts: AttemptEvent[] = []
    const flush = vi.fn(async () => undefined)
    await runWorkerTick({
      rpc, query: vi.fn(), connectors: () => null,
      resolve: async () => null,
      telemetry: { attempt: (e) => { attempts.push(e) }, flush },
    })
    expect(attempts).toHaveLength(2)
    const byTask = Object.fromEntries(attempts.map((a) => [a.taskId, a]))
    expect(byTask.t2.status).toBe("fenced")
    expect(byTask.t1.status).toBe("failed")
    expect(byTask.t1).toMatchObject({ runId: "run-1", organizationId: "org-1", attempt: 1, targetKey: "fake-web" })
    expect(JSON.stringify(attempts)).not.toContain("best CRM")
    expect(flush).toHaveBeenCalledTimes(1)
  })
})

describe("completed settlement path", () => {
  it("carries model, request id and numeric usage only, never hostile provenance or usage values", async () => {
    const hostile = ["Acme answer text", "https://cite.example/page", "Cite Title", "AcmeBrand", "FAKE-REDACTION-TEST-VALUE", "hostile-usage-string"]
    const settleArgs: Record<string, unknown>[] = []
    const rpc: WorkerRpcClient = {
      rpc: vi.fn(async (name: string, args: Record<string, unknown>) => {
        if (name === "claim_measurement_tasks") return { data: [claimRow("t9")], error: null }
        settleArgs.push(args)
        return { data: true, error: null }
      }),
    }
    const dispatcher = vi.fn(async () => ({
      ok: true as const,
      observation: { text: "Acme answer text" },
      usage: { requests: 1, inputTokens: 11, outputTokens: 22, searchCalls: 3, note: "hostile-usage-string" },
      provenance: {
        model: "gpt-x", providerRequestId: "req_ok", answerText: "Acme answer text",
        citations: [{ url: "https://cite.example/page", title: "Cite Title" }],
        limits: { brand: "AcmeBrand" }, apiKey: "FAKE-REDACTION-TEST-VALUE",
      },
    }))
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 207 }))
    const telemetry = createTelemetry(ENV, fetchImpl as unknown as typeof fetch)
    const captured: AttemptEvent[] = []
    const spy = { attempt: (e: AttemptEvent) => { captured.push(e); telemetry.attempt(e) }, flush: () => telemetry.flush() }
    const hooks = createTelemetryHooks(spy)
    await dispatchClaimedBatch(hooks.wrapRpc(rpc), hooks.wrapDispatcher(dispatcher))
    await spy.flush()

    expect(settleArgs[0].p_outcome).toBe("completed")
    expect(captured).toHaveLength(1)
    expect(captured[0]).toMatchObject({
      status: "completed", model: "gpt-x", providerRequestId: "req_ok",
      usage: { requests: 1, inputTokens: 11, outputTokens: 22, searchCalls: 3 },
    })
    expect(Object.keys(captured[0].usage).sort()).toEqual(["inputTokens", "outputTokens", "requests", "searchCalls"])
    const body = String((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body)
    expect(body).toContain("req_ok")
    for (const value of hostile) expect(body).not.toContain(value)
  })
})
