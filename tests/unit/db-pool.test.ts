import { afterEach, describe, expect, it, vi } from "vitest"

import { getPool, withTransaction } from "@/server/db/pool"

function fakeSource(options: { failOn?: string } = {}) {
  const statements: string[] = []
  const release = vi.fn()
  const client = {
    query: vi.fn(async (sql: string) => {
      statements.push(sql)
      if (sql === options.failOn) throw new Error(`${sql} failed`)
      return { rows: [] }
    }),
    release,
  }
  return { source: { connect: vi.fn(async () => client) } as never, statements, release }
}

describe("withTransaction", () => {
  it("commits and returns the client to the pool on success", async () => {
    const { source, statements, release } = fakeSource()

    await expect(withTransaction(async () => "ok", source)).resolves.toBe("ok")
    expect(statements).toEqual(["begin", "commit"])
    expect(release).toHaveBeenCalledWith(undefined)
  })

  it("destroys the client when the transaction body fails", async () => {
    const { source, statements, release } = fakeSource()
    const failure = new Error("boom")

    await expect(withTransaction(async () => { throw failure }, source)).rejects.toBe(failure)
    expect(statements).toEqual(["begin", "rollback"])
    expect(release).toHaveBeenCalledWith(failure)
  })

  it("destroys the client when commit and rollback both fail", async () => {
    const { source, release } = fakeSource({ failOn: "commit" })

    await expect(withTransaction(async () => "ok", source)).rejects.toThrow("commit failed")
    expect(release.mock.calls[0][0]).toBeInstanceOf(Error)
  })
})

describe("getPool", () => {
  const original = process.env.DATABASE_URL

  afterEach(() => {
    process.env.DATABASE_URL = original
  })

  it("survives an idle client error and logs no connection details", () => {
    process.env.DATABASE_URL = "postgresql://user:secret-password@127.0.0.1:1/db"
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const pool = getPool()

    expect(pool.listenerCount("error")).toBe(1)
    expect(() => pool.emit("error", new Error("terminating connection"), {} as never)).not.toThrow()
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret-password")
    log.mockRestore()
  })
})
