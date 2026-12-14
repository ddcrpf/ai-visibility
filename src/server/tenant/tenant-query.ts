import type { Pool, PoolClient } from "pg"
import type { SessionIdentity } from "../auth/session"
import { getPool, withTransaction } from "../db/pool"

type TenantClaims = Pick<SessionIdentity, "userId" | "clerkOrgId">

/** Runs fn as the authenticated role with the session's JWT claims, so every read is filtered by RLS. */
export function withTenantRead<T>(
  identity: TenantClaims,
  fn: (client: PoolClient) => Promise<T>,
  source: Pick<Pool, "connect"> = getPool(),
): Promise<T> {
  const claims = JSON.stringify({ sub: identity.userId, org_id: identity.clerkOrgId })
  return withTransaction(async (client) => {
    await client.query("set local role authenticated")
    await client.query("select set_config('request.jwt.claims', $1, true)", [claims])
    return fn(client)
  }, source)
}
