import { randomUUID } from "node:crypto"

import { authProvider, type AuthProviderName } from "./provider"
import { supabaseSignIn, supabaseSignUp, type SupabaseAuthEnv } from "./supabase-auth"

const USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export type RegisterResult = { userId: string } | "exists" | "unavailable" | "unconfigured" | "forbidden" | "invalid-account"
export type SignInResult = { userId: string } | "invalid" | "unavailable" | "unconfigured" | "no-workspace"

export type AccountDirectory = {
  provider: AuthProviderName
  createLocal: (input: { id: string; email: string; password: string }) => Promise<"created" | "exists">
  verifyLocal: (email: string, password: string) => Promise<string | null>
  createSupabase: (input: { email: string; password: string }) => Promise<{ id: string } | "exists" | "unavailable">
  signInSupabase: (input: { email: string; password: string }) => Promise<{ id: string } | "invalid" | "unavailable">
  findWorkspace: (userId: string) => Promise<unknown>
  onboard: (userId: string, workspaceName: string) => Promise<unknown>
  newId?: () => string
}

function usableId(id: string): boolean {
  return USER_ID.test(id)
}

export async function registerCustomer(
  input: { email: string; password: string; workspaceName: string },
  directory: AccountDirectory,
): Promise<RegisterResult> {
  if (directory.provider === "unconfigured") return "unconfigured"
  let userId: string
  if (directory.provider === "local") {
    userId = (directory.newId ?? randomUUID)()
    const created = await directory.createLocal({ id: userId, email: input.email, password: input.password })
    if (created === "exists") return "exists"
  } else {
    const created = await directory.createSupabase({ email: input.email, password: input.password })
    if (created === "exists" || created === "unavailable") return created
    if (!usableId(created.id)) return "invalid-account"
    userId = created.id
  }
  const workspace = await directory.onboard(userId, input.workspaceName)
  if (workspace === "forbidden") return "forbidden"
  return { userId }
}

export async function authenticateCustomer(
  input: { email: string; password: string },
  directory: AccountDirectory,
): Promise<SignInResult> {
  if (directory.provider === "unconfigured") return "unconfigured"
  let userId: string | null
  if (directory.provider === "local") {
    userId = await directory.verifyLocal(input.email, input.password)
  } else {
    const signedIn = await directory.signInSupabase({ email: input.email, password: input.password })
    if (signedIn === "invalid" || signedIn === "unavailable") return signedIn
    userId = signedIn.id
  }
  if (!userId || !usableId(userId)) return "invalid"
  const workspace = await directory.findWorkspace(userId)
  return workspace ? { userId } : "no-workspace"
}

export function liveDirectory(overrides: Partial<AccountDirectory> = {}): AccountDirectory {
  return {
    provider: authProvider(),
    createLocal: async (input) => {
      const { createLocalAccount } = await import("./accounts")
      return createLocalAccount(input)
    },
    verifyLocal: async (email, password) => {
      const { verifyLocalAccount } = await import("./accounts")
      return verifyLocalAccount(email, password)
    },
    createSupabase: (input) => supabaseSignUp(input, process.env as SupabaseAuthEnv),
    signInSupabase: async (input) => {
      const result = await supabaseSignIn(input, process.env as SupabaseAuthEnv)
      return result
    },
    findWorkspace: async (userId) => {
      const { findWorkspace } = await import("./accounts")
      return findWorkspace(userId)
    },
    onboard: async (userId, workspaceName) => {
      const { onboardWorkspace } = await import("./accounts")
      return onboardWorkspace(userId, workspaceName)
    },
    ...overrides,
  }
}
