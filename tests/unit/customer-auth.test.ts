import { describe, expect, it, vi } from "vitest"

import { parseAccessRequest, parseSignUp, safeNextPath } from "@/server/auth/credentials"
import { signCustomerSession, verifyCustomerSession, workspaceExternalId } from "@/server/auth/customer-session"
import { hashPassword, verifyPassword } from "@/server/auth/passwords"
import { authProvider } from "@/server/auth/provider"
import { authenticateCustomer, registerCustomer, type AccountDirectory } from "@/server/auth/register"
import { supabaseSignIn, supabaseSignUp } from "@/server/auth/supabase-auth"

const secret = "a".repeat(32)
const userId = "11111111-1111-4111-8111-111111111111"
const now = 1_800_000_000

function directory(overrides: Partial<AccountDirectory> = {}): AccountDirectory {
  return {
    provider: "local",
    createLocal: async () => "created",
    verifyLocal: async () => userId,
    createSupabase: async () => ({ id: userId }),
    signInSupabase: async () => ({ id: userId }),
    findWorkspace: async () => ({ organizationId: "org" }),
    onboard: async () => ({ organizationId: "org" }),
    newId: () => userId,
    ...overrides,
  }
}

describe("customer session", () => {
  it("round-trips a workspace user and rejects tampering and expiry", () => {
    const token = signCustomerSession({ userId }, secret, now)
    expect(verifyCustomerSession(token, secret, now + 10)).toEqual({ userId })
    expect(verifyCustomerSession(token, secret, now + 14 * 24 * 60 * 60)).toBeNull()
    const [payload, signature] = token.split(".")
    expect(verifyCustomerSession(`${payload}.${signature.slice(1)}x`, secret, now)).toBeNull()
    expect(workspaceExternalId(userId)).toBe(`ws_${userId}`)
  })
})

describe("passwords", () => {
  it("verifies the password that was hashed and rejects a different one", async () => {
    const stored = await hashPassword("correct-horse")
    expect(stored.startsWith("scrypt$")).toBe(true)
    expect(await verifyPassword("correct-horse", stored)).toBe(true)
    expect(await verifyPassword("wrong-horse", stored)).toBe(false)
    expect(await verifyPassword("correct-horse", "nope")).toBe(false)
  })
})

describe("auth provider", () => {
  it("uses Supabase only when the project keys and session secret are set", () => {
    const supabase = {
      NODE_ENV: "production",
      APP_AUTH_SECRET: secret,
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_ANON_KEY: "anon",
      SUPABASE_SERVICE_ROLE_KEY: "service",
    }
    expect(authProvider(supabase)).toBe("supabase")
    expect(authProvider({ ...supabase, SUPABASE_SERVICE_ROLE_KEY: "" })).toBe("unconfigured")
    expect(authProvider({ NODE_ENV: "development", APP_AUTH_SECRET: secret })).toBe("local")
    expect(authProvider({ NODE_ENV: "production", APP_AUTH_SECRET: secret })).toBe("unconfigured")
  })
})

describe("credentials", () => {
  it("accepts a workspace sign-up and refuses off-site redirects", () => {
    expect(parseSignUp(" Acme ", "Buyer@Brand.in ", "long-enough")).toEqual({
      workspaceName: "Acme",
      email: "buyer@brand.in",
      password: "long-enough",
    })
    expect(parseSignUp("Acme", "not-an-email", "long-enough")).toBeNull()
    expect(parseSignUp("Acme", "a@b.co", "short")).toBeNull()
    expect(parseAccessRequest("a@b.co", "Acme")).toEqual({ email: "a@b.co", company: "Acme" })
    expect(safeNextPath("/billing?plan=growth")).toBe("/billing?plan=growth")
    expect(safeNextPath("https://evil.example")).toBe("/overview")
    expect(safeNextPath("//evil.example")).toBe("/overview")
  })
})

describe("register and sign-in", () => {
  it("creates a local workspace and signs that user back in", async () => {
    const accounts = directory()
    await expect(registerCustomer({ email: "a@b.co", password: "long-enough", workspaceName: "Acme" }, accounts)).resolves.toEqual({ userId })
    await expect(authenticateCustomer({ email: "a@b.co", password: "long-enough" }, accounts)).resolves.toEqual({ userId })
  })

  it("does not sign in a password that has no workspace", async () => {
    await expect(authenticateCustomer({ email: "a@b.co", password: "long-enough" }, directory({ findWorkspace: async () => null }))).resolves.toBe("no-workspace")
    await expect(authenticateCustomer({ email: "a@b.co", password: "long-enough" }, directory({ verifyLocal: async () => null }))).resolves.toBe("invalid")
  })

  it("keeps a Supabase duplicate from creating a second workspace", async () => {
    const onboard = vi.fn(async () => ({ organizationId: "org" }))
    const result = await registerCustomer(
      { email: "a@b.co", password: "long-enough", workspaceName: "Acme" },
      directory({ provider: "supabase", createSupabase: async () => "exists", onboard }),
    )
    expect(result).toBe("exists")
    expect(onboard).not.toHaveBeenCalled()
  })
})

describe("supabase auth client", () => {
  const env = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service" }

  it("creates a confirmed user and signs in with the password grant", async () => {
    const created = await supabaseSignUp({ email: "a@b.co", password: "long-enough" }, env, async () => ({
      ok: true,
      status: 200,
      json: async () => ({ id: userId }),
    }))
    expect(created).toEqual({ id: userId })
    const signedIn = await supabaseSignIn({ email: "a@b.co", password: "long-enough" }, env, async (url) => {
      expect(url).toContain("/auth/v1/token?grant_type=password")
      return { ok: true, status: 200, json: async () => ({ user: { id: userId } }) }
    })
    expect(signedIn).toEqual({ id: userId })
  })

  it("treats a 422 as an existing account and a 400 as a bad password", async () => {
    await expect(supabaseSignUp({ email: "a@b.co", password: "long-enough" }, env, async () => ({ ok: false, status: 422, json: async () => ({}) }))).resolves.toBe("exists")
    await expect(supabaseSignIn({ email: "a@b.co", password: "long-enough" }, env, async () => ({ ok: false, status: 400, json: async () => ({}) }))).resolves.toBe("invalid")
  })
})
