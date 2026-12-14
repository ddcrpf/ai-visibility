import { describe, expect, it, vi } from "vitest"
import type { MeasurementTarget } from "@/server/measurement/contracts"
import { enqueueDueTrackingRuns, trackingFailureCode, trackingIdempotencyKey, type TrackingRpc } from "@/server/tracking/schedule-runs"

const registry: MeasurementTarget[] = [{
  key: "fake-web", connectorId: "fake-web", connectorVersion: "fake-1", sourceClass: "provider-api", model: null, enabled: true,
  markets: ["US"], languages: ["en"], supportsCitations: true,
}]

const definition = {
  brand: { id: "brand", name: "Acme", aliases: [] },
  competitors: [],
  questions: [{ id: "q1", text: "Best CRM?", intentId: "q1", kind: "discovery" }],
  market: "US", language: "en", repetitions: 1, targetKeys: ["fake-web"],
}

function dueRow(overrides: Record<string, unknown> = {}) {
  return {
    organization_id: "org-1", study_id: "study-1", study_version_id: "sv-1", brand_id: "brand-1", actor_id: "user-1",
    cadence: "weekly", period: "2026-W45", definition, ...overrides,
  }
}

function fakeRpc(rows: unknown[], createRun: (args: Record<string, unknown>) => { data: unknown; error: unknown }) {
  const records: Record<string, unknown>[] = []
  const created: Record<string, unknown>[] = []
  const rpc = {
    rpc: vi.fn(async (name: string, args: Record<string, unknown>) => {
      if (name === "due_tracking_runs") return { data: rows, error: null }
      if (name === "record_tracking_run") {
        records.push(args)
        return { data: true, error: null }
      }
      if (name === "create_measurement_run") {
        created.push(args)
        return createRun(args)
      }
      return { data: null, error: { message: `unexpected ${name}` } }
    }),
  } as unknown as TrackingRpc
  return { rpc, records, created }
}

describe("enqueueDueTrackingRuns", () => {
  it("creates the period's run with the period idempotency key and records it", async () => {
    const { rpc, records, created } = fakeRpc([dueRow()], () => ({ data: [{ run_id: "run-1", created: true }], error: null }))
    expect(await enqueueDueTrackingRuns(rpc, registry)).toEqual({ created: 1, existing: 0, failed: 0 })
    expect(created[0]).toMatchObject({
      p_organization_id: "org-1", p_actor_id: "user-1", p_study_version_id: "sv-1", p_idempotency_key: "tracking:weekly:2026-W45",
    })
    expect(records).toEqual([{ p_organization_id: "org-1", p_period: "2026-W45", p_run_id: "run-1", p_error: null }])
  })

  it("records an existing run for a replayed period without counting it as new", async () => {
    const { rpc, records } = fakeRpc([dueRow()], () => ({ data: [{ run_id: "run-1", created: false }], error: null }))
    expect(await enqueueDueTrackingRuns(rpc, registry)).toEqual({ created: 0, existing: 1, failed: 0 })
    expect(records[0]).toMatchObject({ p_run_id: "run-1", p_error: null })
  })

  it("records opaque failure codes and keeps going", async () => {
    const { rpc, records } = fakeRpc(
      [dueRow({ organization_id: "org-1", definition: { broken: true } }), dueRow({ organization_id: "org-2" }), dueRow({ organization_id: "org-3" })],
      (args) => args.p_organization_id === "org-2"
        ? { data: null, error: { code: "42501", message: "Organization membership required" } }
        : { data: [{ run_id: "run-3", created: true }], error: null },
    )
    expect(await enqueueDueTrackingRuns(rpc, registry)).toEqual({ created: 1, existing: 0, failed: 2 })
    expect(records.map((record) => [record.p_organization_id, record.p_run_id, record.p_error])).toEqual([
      ["org-1", null, "invalid-study"], ["org-2", null, "membership-required"], ["org-3", "run-3", null],
    ])
  })

  it("records no-eligible-target when none of the study's targets is available", async () => {
    const { rpc, records, created } = fakeRpc([dueRow()], () => ({ data: null, error: null }))
    await enqueueDueTrackingRuns(rpc, registry.map((target) => ({ ...target, enabled: false })))
    expect(created).toHaveLength(0)
    expect(records[0]).toMatchObject({ p_run_id: null, p_error: "no-eligible-target" })
  })

  it("surfaces a failing due query", async () => {
    const rpc = { rpc: vi.fn(async () => ({ data: null, error: { message: "down" } })) } as unknown as TrackingRpc
    await expect(enqueueDueTrackingRuns(rpc, registry)).rejects.toThrow("due_tracking_runs: down")
  })
})

describe("tracking helpers", () => {
  it("derives one key per cadence and period", () => {
    expect(trackingIdempotencyKey("daily", "2026-11-03")).toBe("tracking:daily:2026-11-03")
  })

  it("maps errors to opaque codes", () => {
    expect(trackingFailureCode(new Error("Idempotency key conflicts with a different measurement request"))).toBe("idempotency-conflict")
    expect(trackingFailureCode(new Error("connection refused at 10.0.0.1"))).toBe("run-creation-failed")
    expect(trackingFailureCode("weird")).toBe("run-creation-failed")
  })
})
