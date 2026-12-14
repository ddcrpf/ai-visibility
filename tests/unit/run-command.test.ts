import { describe, expect, it, vi } from "vitest"
import type { MeasurementPlan } from "@/server/measurement/contracts"
import { createMeasurementRun, type TrustedRunContext } from "@/server/measurement/run-command"

const context: TrustedRunContext = {
  actorId: "clerk-user-a",
  organizationId: "org-a",
  studyVersionId: "version-a",
  idempotencyKey: "request-a",
  policy: { version: "measurement-limits-v1", maxTasks: 4, maxQuestions: 2, maxRepetitions: 2 },
}

const plan: MeasurementPlan = {
  runId: "candidate-run-id",
  organizationId: "org-a",
  studyVersionId: "version-a",
  market: "US",
  language: "en",
  targets: [],
  unavailable: [],
  tasks: [{
    key: "candidate-task-id",
    targetKey: "openai-web",
    questionId: "q1",
    questionText: "Best tool?",
    repetition: 1,
  }],
}

describe("createMeasurementRun", () => {
  it("maps trusted context and frozen plan to the database RPC", async () => {
    const rpc = { rpc: vi.fn().mockResolvedValue({ data: [{ run_id: "durable-run", created: true }], error: null }) }
    await expect(createMeasurementRun(rpc, context, plan)).resolves.toEqual({ runId: "durable-run", created: true })
    expect(rpc.rpc).toHaveBeenCalledWith("create_measurement_run", {
      p_organization_id: context.organizationId,
      p_actor_id: context.actorId,
      p_study_version_id: context.studyVersionId,
      p_idempotency_key: context.idempotencyKey,
      p_plan: plan,
      p_policy: context.policy,
    })
  })

  it("returns an existing run on an exact retry", async () => {
    const rpc = { rpc: vi.fn().mockResolvedValue({ data: [{ run_id: "durable-run", created: false }], error: null }) }
    await expect(createMeasurementRun(rpc, context, plan)).resolves.toEqual({ runId: "durable-run", created: false })
  })

  it("rejects a mismatched tenant/version before database access", async () => {
    const rpc = { rpc: vi.fn() }
    await expect(createMeasurementRun(rpc, context, { ...plan, organizationId: "other-org" })).rejects.toThrow("mismatch")
    expect(rpc.rpc).not.toHaveBeenCalled()
  })

  it("rejects an oversized or empty plan before database access", async () => {
    const rpc = { rpc: vi.fn() }
    await expect(createMeasurementRun(rpc, { ...context, policy: { ...context.policy, maxTasks: 0 } }, plan)).rejects.toThrow("positive integer")
    await expect(createMeasurementRun(rpc, context, { ...plan, tasks: [] })).rejects.toThrow("task limit")
    expect(rpc.rpc).not.toHaveBeenCalled()
  })

  it("maps semantic idempotency conflicts without accepting caller hashes", async () => {
    const rpc = { rpc: vi.fn().mockResolvedValue({ data: null, error: { code: "23505", message: "conflict" } }) }
    await expect(createMeasurementRun(rpc, context, plan)).rejects.toThrow("different measurement request")
    expect(rpc.rpc.mock.calls[0][1]).not.toHaveProperty("p_request_hash")
  })
})
