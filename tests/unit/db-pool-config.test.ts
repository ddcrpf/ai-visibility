import { describe, expect, it } from "vitest"

import { poolConfigFor } from "@/server/db/pool"

describe("poolConfigFor", () => {
  it("verifies Supabase hosts against the Supabase root CA and drops sslmode", () => {
    const config = poolConfigFor("postgresql://postgres.abc:pw@aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres?sslmode=require")
    expect(config.connectionString).not.toContain("sslmode")
    expect(config.ssl).toMatchObject({ rejectUnauthorized: true })
    expect((config.ssl as { ca: string }).ca).toContain("BEGIN CERTIFICATE")
  })

  it("leaves other hosts alone", () => {
    const url = "postgresql://u:p@localhost:5432/db?sslmode=disable"
    expect(poolConfigFor(url)).toEqual({ connectionString: url, max: 10 })
  })

  it("does not throw on an unparseable string", () => {
    expect(poolConfigFor("not a url").connectionString).toBe("not a url")
  })
})
