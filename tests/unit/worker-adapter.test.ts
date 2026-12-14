import { describe, expect, it, vi } from "vitest"
import { claimMeasurementTasks, dispatchClaimedBatch, type WorkerRpcClient } from "@/server/measurement/worker/adapter"

const task = {
  task_id: "task-1",
  organization_id: "org-1",
  run_id: "run-1",
  target_key: "openai-web",
  question_id: "q-1",
  input: { questionText: "test" },
  provider_key: "openai",
  lease_token: "lease-1",
  attempts: 1,
  lease_expires_at: "2026-10-25T12:00:00Z",
  created_at: "2026-10-25T11:59:00Z",
}

describe("durable worker adapter", () => {
  it("claims through the database and maps lease identity without local counters", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [task], error: null })
    const client: WorkerRpcClient = { rpc }

    await expect(claimMeasurementTasks(client, 7)).resolves.toEqual([{
      taskId: "task-1",
      organizationId: "org-1",
      runId: "run-1",
      targetKey: "openai-web",
      questionId: "q-1",
      input: { questionText: "test" },
      providerKey: "openai",
      leaseToken: "lease-1",
      attempts: 1,
      createdAt: "2026-10-25T11:59:00Z",
    }])
    expect(rpc).toHaveBeenCalledWith("claim_measurement_tasks", { p_limit: 7 })
  })

  it("settles each outcome in one fenced RPC carrying usage, provenance and the selected observation", async () => {
    const rpc = vi.fn(async (name: string) => {
      if (name === "claim_measurement_tasks") return { data: [task, { ...task, task_id: "task-2", lease_token: "lease-2", attempts: 2 }], error: null }
      return { data: true, error: null }
    })
    const client: WorkerRpcClient = { rpc }
    const result = await dispatchClaimedBatch(client, async (claimed) => claimed.taskId === "task-1"
      ? { ok: true, observation: { answerText: "a" }, usage: { requests: 1 }, provenance: { connectorId: "c" } }
      : { ok: false, errorCode: "rate-limited", retryAfterSeconds: 2, usage: { requests: 1, inputTokens: 9 } })

    expect(result).toMatchObject({ claimed: 2, completed: 1, failed: 1, fenced: 0, taskIds: ["task-1", "task-2"] })
    expect(rpc).toHaveBeenCalledTimes(3)
    expect(rpc).toHaveBeenCalledWith("settle_measurement_attempt", {
      p_task_id: "task-1", p_lease_token: "lease-1", p_attempt: 1, p_outcome: "completed", p_error_code: null,
      p_retry_after_seconds: null, p_provenance: { connectorId: "c" }, p_usage: { requests: 1 }, p_observation: { answerText: "a" },
    })
    expect(rpc).toHaveBeenCalledWith("settle_measurement_attempt", {
      p_task_id: "task-2", p_lease_token: "lease-2", p_attempt: 2, p_outcome: "failed", p_error_code: "rate-limited",
      p_retry_after_seconds: 2, p_provenance: {}, p_usage: { requests: 1, inputTokens: 9 }, p_observation: null,
    })
  })

  it("surfaces a contradictory settlement instead of reporting success", async () => {
    const client: WorkerRpcClient = { rpc: vi.fn(async (name: string) => name === "claim_measurement_tasks"
      ? { data: [task], error: null }
      : { data: null, error: { message: "Contradictory settlement replay" } }) }
    await expect(dispatchClaimedBatch(client, async () => ({ ok: true, observation: {}, usage: {}, provenance: {} })))
      .rejects.toThrow("settle_measurement_attempt: Contradictory settlement replay")
  })

  it("rejects malformed limits and lets the database reject stale fences", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [], error: null })
    const client: WorkerRpcClient = { rpc }
    await expect(claimMeasurementTasks(client, 0)).rejects.toThrow("1..100")
    expect(rpc).not.toHaveBeenCalled()

    const result = await dispatchClaimedBatch({
      rpc: vi.fn(async (name: string) => name === "claim_measurement_tasks"
        ? { data: [task], error: null }
        : { data: false, error: null }),
    }, async () => ({ ok: true, observation: {}, usage: {}, provenance: {} }))
    expect(result).toMatchObject({ claimed: 1, completed: 0, fenced: 1 })
  })
})
