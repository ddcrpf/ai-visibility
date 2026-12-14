import { describe, expect, it, vi } from "vitest"
import { createPgRpcClient } from "@/server/db/rpc-client"

function fakePool(rows: Record<string, unknown>[] = []) {
  const query = vi.fn(async (...args: unknown[]) => (String(args[0]).startsWith("select") ? { rows } : { rows: [] }))
  const client = { query, release: vi.fn() }
  return { pool: { connect: vi.fn().mockResolvedValue(client) } as never, query, client }
}

describe("createPgRpcClient", () => {
  it("runs named-argument calls as service_role inside a transaction with bound parameters", async () => {
    const { pool, query } = fakePool([{ settle_measurement_attempt: true }])
    const result = await createPgRpcClient(pool).rpc("settle_measurement_attempt", {
      p_task_id: "t", p_lease_token: "l", p_attempt: 1, p_outcome: "completed", p_error_code: null,
      p_retry_after_seconds: null, p_provenance: {}, p_usage: { requests: 1 }, p_observation: { a: 1 },
    })
    expect(result).toEqual({ data: true, error: null })
    expect(query.mock.calls.map((call) => call[0]).slice(0, 3)).toEqual(["begin", "set local role service_role", expect.stringContaining("p_task_id => $1")])
    expect(query.mock.calls[2][1]).toEqual(["t", "l", 1, "completed", null, null, "{}", '{"requests":1}', '{"a":1}'])
    expect(query.mock.calls.at(-1)?.[0]).toBe("commit")
  })

  it("allows the onboarding commands with ordered parameters", async () => {
    const onboard = fakePool([{ onboard_organization: "org-1" }])
    const onboarded = await createPgRpcClient(onboard.pool).rpc("onboard_organization", { p_clerk_org_id: "dev_acme", p_clerk_user_id: "user_1", p_name: "Acme" })
    expect(onboarded).toEqual({ data: "org-1", error: null })
    expect(onboard.query.mock.calls[2][1]).toEqual(["dev_acme", "user_1", "Acme"])

    const ids = { brand_id: "b", study_id: "s", study_version_id: "v" }
    const create = fakePool([ids])
    const created = await createPgRpcClient(create.pool).rpc("create_study_version", {
      p_organization_id: "org-1", p_actor_id: "user_1", p_brand_name: "Acme", p_study_name: "Launch", p_definition: { market: "US" },
    })
    expect(created).toEqual({ data: [ids], error: null })
    expect(create.query.mock.calls[2][0]).toContain("p_definition => $5::jsonb")
    expect(create.query.mock.calls[2][1]).toEqual(["org-1", "user_1", "Acme", "Launch", '{"market":"US"}'])
  })

  it("rejects functions outside the allowlist without touching the database", async () => {
    const { pool } = fakePool()
    const result = await createPgRpcClient(pool).rpc("pg_sleep", {})
    expect(result.error?.message).toMatch(/not allowed/)
    expect((pool as unknown as { connect: ReturnType<typeof vi.fn> }).connect).not.toHaveBeenCalled()
  })

  it("maps database errors to code and message and rolls back", async () => {
    const { pool, query, client } = fakePool()
    query.mockImplementation(async (...args: unknown[]) => {
      if (String(args[0]).startsWith("select")) throw Object.assign(new Error("duplicate"), { code: "23505" })
      return { rows: [] }
    })
    const result = await createPgRpcClient(pool).rpc("claim_measurement_tasks", { p_limit: 1 })
    expect(result).toEqual({ data: null, error: { code: "23505", message: "duplicate" } })
    expect(query.mock.calls.at(-1)?.[0]).toBe("rollback")
    expect(client.release).toHaveBeenCalled()
  })
})
