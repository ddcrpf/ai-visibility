"use server"

import { redirect } from "next/navigation"

import { parseCredentials, safeNextPath } from "@/server/auth/credentials"
import { setCustomerSessionCookie } from "@/server/auth/customer-cookie"
import { authenticateCustomer, liveDirectory } from "@/server/auth/register"

export async function signIn(formData: FormData): Promise<void> {
  const next = safeNextPath(formData.get("next"))
  const credentials = parseCredentials(formData.get("email"), formData.get("password"))
  if (!credentials) redirect(`/sign-in?error=invalid&next=${encodeURIComponent(next)}`)
  let result: Awaited<ReturnType<typeof authenticateCustomer>>
  try {
    result = await authenticateCustomer(credentials, liveDirectory())
  } catch {
    console.error("sign-in failed")
    redirect(`/sign-in?error=unavailable&next=${encodeURIComponent(next)}`)
  }
  if (result === "invalid") redirect(`/sign-in?error=credentials&next=${encodeURIComponent(next)}`)
  if (typeof result === "string") redirect(`/sign-in?error=${result}&next=${encodeURIComponent(next)}`)
  await setCustomerSessionCookie(result.userId)
  redirect(next)
}
