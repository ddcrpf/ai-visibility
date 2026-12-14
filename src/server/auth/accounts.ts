import type { Pool, PoolClient } from "pg"

import { getPool, withTransaction } from "../db/pool"
import { hashPassword, verifyPassword } from "./passwords"
import { workspaceExternalId } from "./customer-session"

export type Workspace = { organizationId: string; clerkOrgId: string; name: string }

type QueryClient = Pick<PoolClient, "query">

async function withService<T>(fn: (client: QueryClient) => Promise<T>, source: Pick<Pool, "connect"> = getPool()): Promise<T> {
  return withTransaction(async (client) => {
    await client.query("set local role service_role")
    return fn(client)
  }, source)
}

export async function findWorkspace(userId: string, source?: Pick<Pool, "connect">): Promise<Workspace | null> {
  return withService(async (client) => {
    const result = await client.query(
      `select o.id as organization_id, o.clerk_organization_id, o.name
       from app_private.memberships m
       join public.organizations o on o.id = m.organization_id
       where m.clerk_user_id = $1 and m.active
       order by (m.role = 'owner') desc, o.created_at asc
       limit 1`,
      [userId],
    )
    const row = result.rows[0] as { organization_id: string; clerk_organization_id: string; name: string } | undefined
    return row ? { organizationId: row.organization_id, clerkOrgId: row.clerk_organization_id, name: row.name } : null
  }, source)
}

export async function onboardWorkspace(userId: string, name: string, source?: Pick<Pool, "connect">): Promise<Workspace | "forbidden"> {
  try {
    return await withService(async (client) => {
      const created = await client.query("select public.onboard_organization($1, $2, $3) as id", [workspaceExternalId(userId), userId, name])
      const organizationId = String((created.rows[0] as { id: string }).id)
      return { organizationId, clerkOrgId: workspaceExternalId(userId), name }
    }, source)
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && (error as { code?: string }).code === "42501") return "forbidden"
    throw error
  }
}

export async function createLocalAccount(
  input: { id: string; email: string; password: string },
  source?: Pick<Pool, "connect">,
): Promise<"created" | "exists"> {
  const passwordHash = await hashPassword(input.password)
  try {
    await withService(async (client) => {
      await client.query("insert into app_private.customer_accounts(id, email, password_hash) values ($1, $2, $3)", [
        input.id,
        input.email,
        passwordHash,
      ])
    }, source)
    return "created"
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && (error as { code?: string }).code === "23505") return "exists"
    throw error
  }
}

export async function verifyLocalAccount(email: string, password: string, source?: Pick<Pool, "connect">): Promise<string | null> {
  const row = await withService(async (client) => {
    const result = await client.query("select id, password_hash from app_private.customer_accounts where email = $1", [email])
    return result.rows[0] as { id: string; password_hash: string } | undefined
  }, source)
  if (!row) return null
  return (await verifyPassword(password, row.password_hash)) ? row.id : null
}

export async function saveAccessRequest(input: { email: string; company: string }, source?: Pick<Pool, "connect">): Promise<void> {
  await withService(async (client) => {
    await client.query("insert into public.access_requests(email, company) values ($1, $2)", [input.email, input.company])
  }, source)
}
