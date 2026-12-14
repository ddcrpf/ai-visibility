import { cookies } from "next/headers"

import {
  CUSTOMER_SESSION_COOKIE,
  CUSTOMER_SESSION_LIFETIME_SECONDS,
  customerAuthSecret,
  signCustomerSession,
} from "./customer-session"

export async function setCustomerSessionCookie(userId: string): Promise<void> {
  const secret = customerAuthSecret()
  if (!secret) throw new Error("APP_AUTH_SECRET is not set")
  const store = await cookies()
  store.set(CUSTOMER_SESSION_COOKIE, signCustomerSession({ userId }, secret), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: CUSTOMER_SESSION_LIFETIME_SECONDS,
  })
}

export async function clearCustomerSessionCookie(): Promise<void> {
  const store = await cookies()
  store.delete(CUSTOMER_SESSION_COOKIE)
}
