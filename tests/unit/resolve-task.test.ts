import { describe, expect, it, vi } from "vitest"
import type { LeasedMeasurementTask } from "@/server/measurement/worker/adapter"
import { resolveLeasedTask } from "@/server/measurement/worker/resolve-task"

const target = { key: "fake-web", connectorId: "fake-web", connectorVersion: "fake-1", sourceClass: "provider-api", model: null, enabled: true, markets: ["US"], languages: ["en"], supportsCitations: true }
const plan = {
  runId: "run-1", organizationId: "org-1", studyVersionId: "sv-1", market: "US", language: "en",
  targets: [target], unavailable: [],
  tasks: [
    { key: "k1", targetKey: "fake-web", questionId: "q1", questionText: "One", repetition: 1 },
    { key: "k2", targetKey: "fake-web", questionId: "q1", questionText: "One", repetition: 2 },
  ],
}
const leased: LeasedMeasurementTask = {
  taskId: "t1", organizationId: "org-1", runId: "run-1", targetKey: "fake-web", questionId: "q1",
  input: {}, providerKey: "fake-web", leaseToken: "l1", attempts: 1, createdAt: "2026-11-01T00:00:00Z",
}
const queryOf = (rows: unknown[]) => ({ query: vi.fn().mockResolvedValue({ rows }) }) as never

describe("resolveLeasedTask", () => {
  it("resolves the matching target and repetition-specific task", async () => {
    const query = queryOf([{ plan, repetition: 2 }])
    const resolved = await resolveLeasedTask(query, leased)
    expect(resolved?.target.key).toBe("fake-web")
    expect(resolved?.task.key).toBe("k2")
  })

  it("resolves the task of the leased row's city", async () => {
    const cityPlan = {
      ...plan, market: "IN", cities: ["delhi", "pune"],
      tasks: [
        { key: "kd", targetKey: "fake-web", questionId: "q1", questionText: "One", repetition: 1, city: "delhi" },
        { key: "kp", targetKey: "fake-web", questionId: "q1", questionText: "One", repetition: 1, city: "pune" },
      ],
    }
    expect((await resolveLeasedTask(queryOf([{ plan: cityPlan, repetition: 1, city: "pune" }]), leased))?.task.key).toBe("kp")
    expect(await resolveLeasedTask(queryOf([{ plan: cityPlan, repetition: 1, city: "kolkata" }]), leased)).toBeNull()
    expect(await resolveLeasedTask(queryOf([{ plan: cityPlan, repetition: 1, city: null }]), leased)).toBeNull()
  })

  it("scopes the lookup by task, run and organization", async () => {
    const query = queryOf([{ plan, repetition: 1 }])
    await resolveLeasedTask(query, leased)
    expect((query as unknown as { query: ReturnType<typeof vi.fn> }).query.mock.calls[0][1]).toEqual(["t1", "run-1", "org-1"])
  })

  it("returns null when no row matches the organization", async () => {
    expect(await resolveLeasedTask(queryOf([]), { ...leased, organizationId: "org-2" })).toBeNull()
  })

  it("returns null when the stored plan belongs to another organization", async () => {
    expect(await resolveLeasedTask(queryOf([{ plan: { ...plan, organizationId: "org-9" }, repetition: 1 }]), leased)).toBeNull()
  })

  it("returns null for an unknown target key", async () => {
    expect(await resolveLeasedTask(queryOf([{ plan, repetition: 1 }]), { ...leased, targetKey: "nope" })).toBeNull()
  })

  it("returns null for an unknown question", async () => {
    expect(await resolveLeasedTask(queryOf([{ plan, repetition: 1 }]), { ...leased, questionId: "q9" })).toBeNull()
  })
})
