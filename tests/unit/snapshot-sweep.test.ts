import type { Pool } from "pg"
import { describe, expect, it, vi } from "vitest"
import { publishMissingSnapshots, snapshotFailureReason } from "../../src/server/measurement/analysis/snapshot-builder"

const unparseableRun = { id: "bad-definition", organization_id: "o", study_version_id: "v", status: "completed", plan: {}, definition: { brand: {} } }

function fakePool(runs: string[]) {
  const recorded: unknown[][] = []
  const client = {
    query: vi.fn(async (sql: string, values?: unknown[]) => {
      if (sql.includes("record_snapshot_failure")) recorded.push(values ?? [])
      return { rows: [] }
    }),
    release: vi.fn(),
  }
  const query = vi.fn(async (sql: string, params: unknown[]) => {
    if (sql.includes("not exists")) return { rows: runs.map((id) => ({ id })) }
    if (params[0] === "throws-text") throw new Error("Acme customer text")
    if (params[0] === "throws-code") throw Object.assign(new Error("Acme timeout"), { code: "57014" })
    if (params[0] === "connection-lost") throw Object.assign(new Error("Acme gone"), { code: "08006" })
    if (params[0] === "socket-refused") throw Object.assign(new Error("Acme refused"), { code: "ECONNREFUSED" })
    if (params[0] === "bad-definition") return { rows: [unparseableRun] }
    return { rows: [] }
  })
  return { pool: { query, connect: vi.fn().mockResolvedValue(client) } as unknown as Pool, query, recorded }
}

describe("publishMissingSnapshots", () => {
  it("records each failing run once with an opaque reason and keeps sweeping", async () => {
    const { pool, query, recorded } = fakePool(["throws-text", "throws-code", "bad-definition", "gone-run"])
    const result = await publishMissingSnapshots(pool, 5)
    expect(query.mock.calls[0][1]).toEqual([5])
    expect(result).toEqual({
      published: 0,
      failed: 3,
      failures: [
        { runId: "throws-text", reason: "build-error" },
        { runId: "throws-code", reason: "57014" },
        { runId: "bad-definition", reason: "unparseable-definition" },
      ],
    })
    expect(recorded).toContainEqual(["throws-text", "build-error"])
    expect(recorded).toContainEqual(["throws-code", "57014"])
    expect(recorded).toContainEqual(["bad-definition", "unparseable-definition"])
    expect(JSON.stringify({ result, recorded })).not.toContain("Acme")
  })

  it("does not record a transient database failure, so the next sweep retries the run", async () => {
    const { pool, recorded } = fakePool(["connection-lost", "socket-refused"])
    const result = await publishMissingSnapshots(pool, 5)
    expect(result.failures).toEqual([
      { runId: "connection-lost", reason: "08006" },
      { runId: "socket-refused", reason: "ECONNREFUSED" },
    ])
    expect(recorded).toEqual([])
  })

  it("never turns message text into a reason", () => {
    expect(snapshotFailureReason(Object.assign(new Error("x"), { code: "has spaces" }))).toBe("build-error")
    expect(snapshotFailureReason("plain")).toBe("build-error")
    expect(snapshotFailureReason(null)).toBe("build-error")
  })
})
