type FetchLike = (input: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>

export type SupabaseAuthEnv = { SUPABASE_URL?: string; SUPABASE_ANON_KEY?: string; SUPABASE_SERVICE_ROLE_KEY?: string }
export type SupabaseAccount = { id: string }

function userId(body: unknown): string | null {
  if (typeof body !== "object" || body === null) return null
  const user = "user" in body ? (body as { user?: { id?: unknown } }).user : body
  const id = typeof user === "object" && user !== null && "id" in user ? (user as { id: unknown }).id : null
  return typeof id === "string" ? id : null
}

/** Creates a confirmed user with the service role so a customer can start without waiting on email delivery. */
export async function supabaseSignUp(
  input: { email: string; password: string },
  env: SupabaseAuthEnv,
  fetchImpl: FetchLike = fetch,
): Promise<SupabaseAccount | "exists" | "unavailable"> {
  const base = env.SUPABASE_URL
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY
  if (!base || !serviceKey) return "unavailable"
  let response: { ok: boolean; status: number; json: () => Promise<unknown> }
  try {
    response = await fetchImpl(`${base.replace(/\/$/, "")}/auth/v1/admin/users`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email: input.email, password: input.password, email_confirm: true }),
    })
  } catch {
    return "unavailable"
  }
  if (response.status === 422) return "exists"
  if (!response.ok) return "unavailable"
  const id = userId(await response.json())
  return id ? { id } : "unavailable"
}

export async function supabaseSignIn(
  input: { email: string; password: string },
  env: SupabaseAuthEnv,
  fetchImpl: FetchLike = fetch,
): Promise<SupabaseAccount | "invalid" | "unavailable"> {
  const base = env.SUPABASE_URL
  const anonKey = env.SUPABASE_ANON_KEY
  if (!base || !anonKey) return "unavailable"
  let response: { ok: boolean; status: number; json: () => Promise<unknown> }
  try {
    response = await fetchImpl(`${base.replace(/\/$/, "")}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: anonKey, "Content-Type": "application/json" },
      body: JSON.stringify({ email: input.email, password: input.password }),
    })
  } catch {
    return "unavailable"
  }
  if (response.status === 400 || response.status === 401) return "invalid"
  if (!response.ok) return "unavailable"
  const id = userId(await response.json())
  return id ? { id } : "unavailable"
}
