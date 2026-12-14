import { customerAuthSecret } from "./customer-session"

export type AuthProviderName = "supabase" | "local" | "unconfigured"
type Env = Record<string, string | undefined>

/**
 * Supabase Auth when the project URL, anon key, service role key and APP_AUTH_SECRET are all set.
 * Otherwise a local password table, and only outside production. Production without Supabase refuses sign-in.
 */
export function authProvider(env: Env = process.env): AuthProviderName {
  const secret = customerAuthSecret(env)
  if (!secret) return "unconfigured"
  if (env.SUPABASE_URL && env.SUPABASE_ANON_KEY && env.SUPABASE_SERVICE_ROLE_KEY) return "supabase"
  if (env.NODE_ENV !== "production") return "local"
  return "unconfigured"
}
