"use server"

import { cookies } from "next/headers"
import { redirect } from "next/navigation"

import { clearCustomerSessionCookie } from "@/server/auth/customer-cookie"
import { DEV_SESSION_COOKIE } from "@/server/auth/dev-session"

export async function signOut(): Promise<void> {
  await clearCustomerSessionCookie()
  const store = await cookies()
  store.delete(DEV_SESSION_COOKIE)
  redirect("/")
}
