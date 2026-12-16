import { describe, expect, it, vi } from "vitest"
import { connectorFor, TARGET_REGISTRY } from "@/server/measurement/targets"
import type { WorkerRpcClient } from "@/server/measurement/worker/adapter"
import { runWorkerTick } from "@/server/measurement/worker/runner"

function claimRow(taskId: string, runId: string) {
  return {
    task_id: taskId, organization_id: "org-1", run_id: runId, target_key: "fake-web", question_id: "q1",
    input: {}, provider_key: "fake-web", lease_token: `lease-${taskId}`, attempts: 1,
    lease_expires_at: "2026-11-01T00:01:00Z", created_at: "2026-11-01T00:00:00Z",
  }
}

function fakeRpc(rows: unknown[]) {
  const calls: string[] = []
  const rpc: WorkerRpcClient = {
    rpc: vi.fn(async (name: string) => {
      calls.push(name)
      if (name === "claim_measurement_tasks") return { data: rows, error: null }
      if (name === "settle_measurement_attempt") return { data: true, error: null }
      return { data: [{}], error: null }
    }),
  }
  return { rpc, calls }
}

describe("runWorkerTick", () => {
  it("reconciles before claiming", async () => {
    const { rpc, calls } = fakeRpc([])
    const query = vi.fn()
    await runWorkerTick({ rpc, resolve: async () => null, connectors: () => null, query })
    expect(calls).toEqual(["reconcile_measurement_work", "claim_measurement_tasks", "evaluate_operational_alerts"])
    expect(query).not.toHaveBeenCalled()
  })

  it("evaluates operational alerts once after the batch and surfaces its failure", async () => {
    const { rpc, calls } = fakeRpc([claimRow("t1", "run-a")])
    const query = vi.fn().mockResolvedValue({ rows: [] })
    await runWorkerTick({ rpc, resolve: async () => null, connectors: () => null, query })
    expect(calls.filter((name) => name === "evaluate_operational_alerts")).toHaveLength(1)
    expect(calls.at(-1)).toBe("evaluate_operational_alerts")

    const failing: WorkerRpcClient = {
      rpc: vi.fn(async (name: string) => name === "evaluate_operational_alerts"
        ? { data: null, error: { message: "boom" } }
        : { data: name === "claim_measurement_tasks" ? [] : [{}], error: null }),
    }
    await expect(runWorkerTick({ rpc: failing, resolve: async () => null, connectors: () => null, query }))
      .rejects.toThrow("evaluate_operational_alerts: boom")
  })

  it("still notifies terminal runs when alert evaluation fails, then rejects the tick", async () => {
    const failing: WorkerRpcClient = {
      rpc: vi.fn(async (name: string) => {
        if (name === "claim_measurement_tasks") return { data: [claimRow("t1", "run-a")], error: null }
        if (name === "settle_measurement_attempt") return { data: true, error: null }
        if (name === "evaluate_operational_alerts") return { data: null, error: { message: "boom" } }
        return { data: [{}], error: null }
      }),
    }
    const query = vi.fn().mockResolvedValue({ rows: [{ id: "run-a", status: "completed" }] })
    const afterRunTerminal = vi.fn().mockResolvedValue(undefined)
    await expect(runWorkerTick({ rpc: failing, resolve: async () => null, connectors: () => null, query, afterRunTerminal }))
      .rejects.toThrow("evaluate_operational_alerts: boom")
    expect(afterRunTerminal.mock.calls.map((call) => call[0])).toEqual(["run-a"])
  })

  it("notifies once per terminal run and never for running runs", async () => {
    const { rpc } = fakeRpc([claimRow("t1", "run-a"), claimRow("t2", "run-a"), claimRow("t3", "run-b"), claimRow("t4", "run-c")])
    const query = vi.fn().mockResolvedValue({
      rows: [{ id: "run-a", status: "completed" }, { id: "run-b", status: "running" }, { id: "run-c", status: "cancelled" }],
    })
    const afterRunTerminal = vi.fn().mockResolvedValue(undefined)
    const result = await runWorkerTick({ rpc, resolve: async () => null, connectors: () => null, query, afterRunTerminal })
    expect(result.claimed).toBe(4)
    expect(afterRunTerminal.mock.calls.map((call) => call[0])).toEqual(["run-a", "run-c"])
  })
})

describe("fake-web target", () => {
  const find = (env: Record<string, string>) => TARGET_REGISTRY(env).find((item) => item.key === "fake-web")

  it("is absent from the registry and has no connector unless APP_FAKE_CONNECTORS=true", () => {
    expect(find({})).toBeUndefined()
    expect(connectorFor("fake-web", {})).toBeNull()
  })

  it("is enabled outside production when APP_FAKE_CONNECTORS=true", () => {
    expect(find({ APP_FAKE_CONNECTORS: "true" })?.enabled).toBe(true)
    expect(connectorFor("fake-web", { APP_FAKE_CONNECTORS: "true" })?.id).toBe("fake-web")
  })

  it("stays off in production", () => {
    const env = { APP_FAKE_CONNECTORS: "true", NODE_ENV: "production" }
    expect(find(env)).toBeUndefined()
    expect(connectorFor("fake-web", env)).toBeNull()
  })

  it("has no connector yet for provider targets", () => {
    expect(connectorFor("openai-web-search", { APP_FAKE_CONNECTORS: "true" })).toBeNull()
  })
})

describe("runWorkerTick limits override", () => {
  it("passes the supplied limits through to the connector budget", async () => {
    const { rpc } = fakeRpc([claimRow("t1", "run-a")])
    const seen: unknown[] = []
    const target = { key: "fake-web", connectorId: "fake-web", connectorVersion: "1", sourceClass: "provider-api", model: "m", enabled: true, markets: ["US"], languages: ["en"], supportsCitations: true } as const
    const task = { key: "k", targetKey: "fake-web", questionId: "q1", questionText: "q", repetition: 1 }
    const plan = { runId: "run-a", organizationId: "org-1", studyVersionId: "s", market: "US", language: "en", targets: [target], unavailable: [], tasks: [task] }
    const limits = { version: "connector-limits-v1", maxRequests: 1, maxSearchCalls: 2, maxOutputTokens: 800, maxRetries: 0 } as const
    await runWorkerTick({
      rpc, enabled: true, limits,
      resolve: async () => ({ target, plan, task }) as never,
      connectors: () => ({ id: "fake-web", locationSupport: "city" as const, collect: async ({ budget }) => { seen.push(budget?.limits); throw new Error("stop") } }),
      query: async () => ({ rows: [] }),
    })
    expect(seen).toEqual([limits])
  })
})
