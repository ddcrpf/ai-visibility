import { describe, expect, it, vi } from "vitest"
import type { WorkerRpcClient } from "@/server/measurement/worker/adapter"
import { runWorkerSlots } from "@/server/measurement/worker/slots"

function claimRow(n: number) {
  return {
    task_id: `t${n}`, organization_id: "org-1", run_id: `run-${n}`, target_key: "fake-web", question_id: "q1",
    input: {}, provider_key: "fake-web", lease_token: `lease-${n}`, attempts: 1,
    lease_expires_at: "2026-11-01T00:01:00Z", created_at: "2026-11-01T00:00:00Z",
  }
}

/** Grants up to p_limit queued tasks per claim, like the database with no cap below the slot count. */
function queueRpc(total: number) {
  let next = 0
  const limits: number[] = []
  const calls: string[] = []
  const rpc: WorkerRpcClient = {
    rpc: vi.fn(async (name: string, args: Record<string, unknown>) => {
      calls.push(name)
      if (name === "claim_measurement_tasks") {
        limits.push(Number(args.p_limit))
        const granted = Array.from({ length: Math.min(Number(args.p_limit), total - next) }, () => claimRow(++next))
        return { data: granted, error: null }
      }
      if (name === "settle_measurement_attempt") return { data: true, error: null }
      return { data: [{}], error: null }
    }),
  }
  return { rpc, limits, calls }
}

const noRows = async () => ({ rows: [] })

describe("runWorkerSlots", () => {
  it("refills a slot as soon as its call settles, without waiting for slower calls", async () => {
    const { rpc, limits, calls } = queueRpc(5)
    const delays = [200, 10, 10, 10, 10]
    let active = 0
    let peak = 0
    const order: string[] = []
    const resolve = async (task: { taskId: string }) => {
      active += 1
      peak = Math.max(peak, active)
      await new Promise((done) => setTimeout(done, delays[Number(task.taskId.slice(1)) - 1]))
      active -= 1
      order.push(task.taskId)
      return null
    }
    let settled = 0
    await runWorkerSlots({ rpc, resolve, connectors: () => null, query: noRows }, {
      slots: 2, idleMs: 1000, shouldStop: () => settled >= 5, onSettled: () => { settled += 1 },
    })
    expect(settled).toBe(5)
    expect(peak).toBe(2)
    // t2..t5 cycle through the second slot while t1 is still in flight.
    expect(order).toEqual(["t2", "t3", "t4", "t5", "t1"])
    expect(limits[0]).toBe(2)
    expect(calls).not.toContain("reconcile_measurement_work")
    expect(calls).not.toContain("evaluate_operational_alerts")
  })

  it("runs the terminal-run hook for a settled task's finished run", async () => {
    const { rpc } = queueRpc(1)
    const terminal: string[] = []
    let settled = 0
    await runWorkerSlots({
      rpc, resolve: async () => null, connectors: () => null,
      query: async () => ({ rows: [{ id: "run-1", status: "failed" }] }),
      afterRunTerminal: async (runId) => { terminal.push(runId) },
    }, { slots: 1, idleMs: 5, shouldStop: () => settled >= 1, onSettled: () => { settled += 1 } })
    await vi.waitFor(() => expect(terminal).toEqual(["run-1"]))
  })

  it("dispatches and settles even without an onSettled callback", async () => {
    const { rpc, calls } = queueRpc(2)
    const resolved: string[] = []
    await runWorkerSlots({
      rpc, resolve: async (task) => { resolved.push(task.taskId); return null }, connectors: () => null, query: noRows,
    }, { slots: 2, idleMs: 5, shouldStop: () => calls.filter((name) => name === "settle_measurement_attempt").length >= 2 })
    expect(resolved).toEqual(["t1", "t2"])
  })

  it("reports claim errors and keeps polling", async () => {
    const rpc: WorkerRpcClient = { rpc: vi.fn(async () => ({ data: null, error: { message: "down" } })) }
    const errors: unknown[] = []
    await runWorkerSlots({ rpc, resolve: async () => null, connectors: () => null, query: noRows }, {
      slots: 1, idleMs: 1, shouldStop: () => errors.length >= 3, onError: (error) => errors.push(error),
    })
    expect(errors).toHaveLength(3)
  })

  it("refuses a slot count outside 1..64", async () => {
    const deps = { rpc: { rpc: vi.fn() }, resolve: async () => null, connectors: () => null, query: noRows }
    for (const slots of [0, 65, 1.5]) {
      await expect(runWorkerSlots(deps, { slots, idleMs: 1, shouldStop: () => true })).rejects.toThrow("Worker slots must be 1..64")
    }
  })
})
