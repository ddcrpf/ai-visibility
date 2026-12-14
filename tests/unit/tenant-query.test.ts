import { describe, expect, it, vi } from "vitest"

import { withTenantRead } from "@/server/tenant/tenant-query"

const identity = { userId: "user_1", clerkOrgId: "dev_acme", organizationId: "11111111-1111-4111-8111-111111111111" }

function fakePool() {
  const query = vi.fn<(text: string, values?: unknown[]) => Promise<{ rows: unknown[] }>>(async () => ({ rows: [{ id: "row" }] }))
  const client = { query, release: vi.fn() }
  return { pool: { connect: vi.fn().mockResolvedValue(client) } as never, query, client }
}

describe("withTenantRead", () => {
  it("runs the read as authenticated with the session's claims inside one transaction", async () => {
    const { pool, query, client } = fakePool()
    const rows = await withTenantRead(identity, async (db) => (await db.query("select id from public.brands")).rows, pool)
    expect(rows).toEqual([{ id: "row" }])
    expect(query.mock.calls.map((call) => call[0])).toEqual([
      "begin",
      "set local role authenticated",
      "select set_config('request.jwt.claims', $1, true)",
      "select id from public.brands",
      "commit",
    ])
    expect(JSON.parse(String(query.mock.calls[2][1]?.[0]))).toEqual({ sub: "user_1", org_id: "dev_acme" })
    expect(client.release).toHaveBeenCalled()
  })

  it("rolls back when the read fails", async () => {
    const { pool, query } = fakePool()
    await expect(withTenantRead(identity, async () => { throw new Error("boom") }, pool)).rejects.toThrow("boom")
    expect(query.mock.calls.at(-1)?.[0]).toBe("rollback")
  })
})
