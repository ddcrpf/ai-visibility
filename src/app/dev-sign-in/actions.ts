"use server"

import { cookies } from "next/headers"
import { notFound, redirect } from "next/navigation"

import {
  DEV_SESSION_COOKIE,
  DEV_SESSION_LIFETIME_SECONDS,
  devAuthSecret,
  parseDevSignIn,
  signDevSession,
} from "@/server/auth/dev-session"
import { getPool } from "@/server/db/pool"
import { createPgRpcClient } from "@/server/db/rpc-client"

/** Local-development sign-in: onboards (or re-enters) the organization, then sets the signed session cookie. */
export async function devSignIn(formData: FormData): Promise<void> {
  const secret = devAuthSecret()
  if (!secret) notFound()
  const input = parseDevSignIn(formData.get("userId"), formData.get("organizationName"))
  if (!input) redirect("/dev-sign-in?error=invalid")

  const result = await createPgRpcClient(getPool()).rpc("onboard_organization", {
    p_clerk_org_id: input.clerkOrgId,
    p_clerk_user_id: input.userId,
    p_name: input.name,
  })
  if ((result.error as { code?: string } | null)?.code === "42501") redirect("/dev-sign-in?error=forbidden")
  if (result.error) throw new Error("Dev sign-in could not onboard the organization")

  const cookieStore = await cookies()
  cookieStore.set(DEV_SESSION_COOKIE, signDevSession(input, secret), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: DEV_SESSION_LIFETIME_SECONDS,
  })
  redirect("/onboarding")
}
