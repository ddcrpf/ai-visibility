import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { findWorkspace } from "./accounts"
import { CUSTOMER_SESSION_COOKIE, customerAuthSecret, verifyCustomerSession } from "./customer-session"
import { withTenantRead } from "../tenant/tenant-query"
import { DEV_SESSION_COOKIE, devAuthSecret, verifyDevSession, type DevSession } from "./dev-session"

export type SessionIdentity = { userId: string; clerkOrgId: string; organizationId: string }

/** Resolves the organization through RLS, so a missing or revoked membership yields null. */
async function resolveOrganization(session: DevSession): Promise<string | null> {
  return withTenantRead(session, async (client) => {
    const result = await client.query<{ id: string }>(
      "select id from public.organizations where clerk_organization_id = $1",
      [session.clerkOrgId],
    )
    return result.rows[0]?.id ?? null
  })
}

async function readDevIdentity(): Promise<SessionIdentity | null> {
  const secret = devAuthSecret()
  if (!secret) return null
  const token = (await cookies()).get(DEV_SESSION_COOKIE)?.value
  const session = token ? verifyDevSession(token, secret) : null
  if (!session) return null
  const organizationId = await resolveOrganization(session)
  return organizationId ? { ...session, organizationId } : null
}

async function readCustomerIdentity(): Promise<SessionIdentity | null> {
  const secret = customerAuthSecret()
  if (!secret) return null
  const token = (await cookies()).get(CUSTOMER_SESSION_COOKIE)?.value
  const session = token ? verifyCustomerSession(token, secret) : null
  if (!session) return null
  const workspace = await findWorkspace(session.userId)
  if (!workspace) return null
  return { userId: session.userId, clerkOrgId: workspace.clerkOrgId, organizationId: workspace.organizationId }
}

/**
 * The signed-in identity, or null. Development can still use the HMAC dev session.
 * Customers use Supabase Auth when it is configured, and a local password account otherwise.
 * Either way the workspace is the organization row, checked through membership.
 */
export async function getSessionIdentity(): Promise<SessionIdentity | null> {
  return (await readDevIdentity()) ?? (await readCustomerIdentity())
}

/** True only when the operator has deliberately switched on the sample report. Customer environments leave it unset. */
export function sampleReportEnabled(): boolean {
  return process.env.APP_SAMPLE_REPORT === "true"
}

/**
 * Pages in the signed-in application. A visitor without a session is sent to sign-in and returns to `next` afterwards.
 * Sample mode (APP_SAMPLE_REPORT=true, for the visual review and browser tests) keeps the signed-out preview.
 */
export async function requireViewer(next: string): Promise<SessionIdentity | null> {
  const identity = await getSessionIdentity()
  if (identity) return identity
  if (sampleReportEnabled()) return null
  redirect(`/sign-in?next=${encodeURIComponent(next)}`)
}
