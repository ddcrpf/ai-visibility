"use server"

import { redirect } from "next/navigation"

import { parseSignUp } from "@/server/auth/credentials"
import { setCustomerSessionCookie } from "@/server/auth/customer-cookie"
import { liveDirectory, registerCustomer } from "@/server/auth/register"

export async function signUp(formData: FormData): Promise<void> {
  const input = parseSignUp(formData.get("workspaceName"), formData.get("email"), formData.get("password"))
  if (!input) redirect("/sign-up?error=invalid")
  let result: Awaited<ReturnType<typeof registerCustomer>>
  try {
    result = await registerCustomer(input, liveDirectory())
  } catch (error) {
    // Name the failure (error code and message, never the connection string) so a deploy problem is diagnosable from the logs.
    console.error("sign-up failed:", error instanceof Error ? `${(error as { code?: string }).code ?? error.name}: ${error.message}` : "unknown")
    redirect("/sign-up?error=unavailable")
  }
  if (typeof result === "string") redirect(`/sign-up?error=${result}`)
  await setCustomerSessionCookie(result.userId)
  redirect("/onboarding")
}
