import { createHmac, timingSafeEqual } from "node:crypto"

/** Signed app session. Supabase Auth checks the password; this cookie is what the app reads afterwards. */
export const CUSTOMER_SESSION_COOKIE = "fp_customer_session"
export const CUSTOMER_SESSION_LIFETIME_SECONDS = 14 * 24 * 60 * 60

const USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const MIN_SECRET_LENGTH = 32

export type CustomerSession = { userId: string }
type Env = Record<string, string | undefined>

export function customerAuthSecret(env: Env = process.env): string | null {
  const secret = env.APP_AUTH_SECRET
  return secret && secret.length >= MIN_SECRET_LENGTH ? secret : null
}

function sign(payloadPart: string, secret: string): Buffer {
  return createHmac("sha256", secret).update(payloadPart).digest()
}

export function signCustomerSession(session: CustomerSession, secret: string, nowSeconds = Math.floor(Date.now() / 1000)): string {
  const payload = { userId: session.userId, exp: nowSeconds + CUSTOMER_SESSION_LIFETIME_SECONDS }
  const payloadPart = Buffer.from(JSON.stringify(payload)).toString("base64url")
  return `${payloadPart}.${sign(payloadPart, secret).toString("base64url")}`
}

function hasValidSignature(payloadPart: string, signaturePart: string, secret: string): boolean {
  const expected = sign(payloadPart, secret)
  const provided = Buffer.from(signaturePart, "base64url")
  return provided.length === expected.length && timingSafeEqual(provided, expected)
}

export function verifyCustomerSession(token: string, secret: string, nowSeconds = Math.floor(Date.now() / 1000)): CustomerSession | null {
  const parts = token.split(".")
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null
  if (!hasValidSignature(parts[0], parts[1], secret)) return null
  try {
    const payload: unknown = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"))
    if (typeof payload !== "object" || payload === null) return null
    const { userId, exp } = payload as Record<string, unknown>
    if (typeof userId !== "string" || !USER_ID.test(userId)) return null
    if (typeof exp !== "number" || !Number.isSafeInteger(exp) || exp <= nowSeconds) return null
    return { userId }
  } catch {
    return null
  }
}

/** External organization id stored in organizations.clerk_organization_id. One workspace per account. */
export function workspaceExternalId(userId: string): string {
  return `ws_${userId}`
}
