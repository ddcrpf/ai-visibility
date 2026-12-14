import { afterEach, describe, expect, it, vi } from "vitest"

import {
  DEV_SESSION_LIFETIME_SECONDS,
  devAuthSecret,
  parseDevSignIn,
  signDevSession,
  verifyDevSession,
} from "@/server/auth/dev-session"
import { getSessionIdentity } from "@/server/auth/session"

const secret = "s".repeat(32)
const session = { userId: "user_1", clerkOrgId: "dev_acme" }
const now = 1_800_000_000

function enabledEnv(overrides: Record<string, string | undefined> = {}) {
  return { APP_DEV_AUTH: "true", NODE_ENV: "development", APP_DEV_AUTH_SECRET: secret, ...overrides }
}

describe("dev session token", () => {
  it("round-trips the user and organization through a signed token", () => {
    const token = signDevSession(session, secret, now)
    expect(token).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/)
    expect(verifyDevSession(token, secret, now + 60)).toEqual(session)
  })

  it("rejects a tampered signature, a tampered payload and a different secret", () => {
    const token = signDevSession(session, secret, now)
    const [payload, signature] = token.split(".")
    const flipped = (signature.startsWith("A") ? "B" : "A") + signature.slice(1)
    const forged = Buffer.from(JSON.stringify({ ...session, userId: "admin", exp: now + 3600 })).toString("base64url")
    expect(verifyDevSession(`${payload}.${flipped}`, secret, now)).toBeNull()
    expect(verifyDevSession(`${forged}.${signature}`, secret, now)).toBeNull()
    expect(verifyDevSession(token, "t".repeat(32), now)).toBeNull()
    expect(verifyDevSession(`${payload}.`, secret, now)).toBeNull()
    expect(verifyDevSession("not-a-token", secret, now)).toBeNull()
  })

  it("rejects an expired token", () => {
    const token = signDevSession(session, secret, now)
    expect(verifyDevSession(token, secret, now + DEV_SESSION_LIFETIME_SECONDS - 1)).toEqual(session)
    expect(verifyDevSession(token, secret, now + DEV_SESSION_LIFETIME_SECONDS)).toBeNull()
  })
})

describe("dev auth gate", () => {
  afterEach(() => vi.unstubAllEnvs())

  it("is enabled only with the flag, a non-production runtime and a 32+ character secret", () => {
    expect(devAuthSecret(enabledEnv())).toBe(secret)
    expect(devAuthSecret(enabledEnv({ APP_DEV_AUTH: "false" }))).toBeNull()
    expect(devAuthSecret(enabledEnv({ APP_DEV_AUTH: undefined }))).toBeNull()
    expect(devAuthSecret(enabledEnv({ NODE_ENV: "production" }))).toBeNull()
    expect(devAuthSecret(enabledEnv({ APP_DEV_AUTH_SECRET: "s".repeat(31) }))).toBeNull()
    expect(devAuthSecret(enabledEnv({ APP_DEV_AUTH_SECRET: undefined }))).toBeNull()
  })

  it("returns no identity when dev auth is disabled", async () => {
    vi.stubEnv("APP_DEV_AUTH", "true")
    vi.stubEnv("APP_DEV_AUTH_SECRET", secret)
    vi.stubEnv("APP_AUTH_SECRET", "")
    vi.stubEnv("NODE_ENV", "production")
    await expect(getSessionIdentity()).resolves.toBeNull()
  })
})

describe("dev sign-in input", () => {
  it("derives a dev organization id from the organization name", () => {
    expect(parseDevSignIn("user_1", "  Acme & Co. ")).toEqual({ userId: "user_1", clerkOrgId: "dev_acme-co", name: "Acme & Co." })
  })

  it("rejects invalid user ids and organization names", () => {
    expect(parseDevSignIn("", "Acme")).toBeNull()
    expect(parseDevSignIn("user 1", "Acme")).toBeNull()
    expect(parseDevSignIn("u".repeat(65), "Acme")).toBeNull()
    expect(parseDevSignIn("user_1", "")).toBeNull()
    expect(parseDevSignIn("user_1", "a".repeat(81))).toBeNull()
    expect(parseDevSignIn("user_1", "!!!")).toBeNull()
    expect(parseDevSignIn(null, "Acme")).toBeNull()
  })

  it("caps the organization slug at 60 characters", () => {
    expect(parseDevSignIn("user_1", "b".repeat(80))?.clerkOrgId).toBe(`dev_${"b".repeat(60)}`)
  })
})
