import { createHmac, timingSafeEqual } from "node:crypto"

/** Local-development identity only. The Clerk adapter replaces this before any hosted environment. */
export const DEV_SESSION_COOKIE = "fp_dev_session"
export const DEV_SESSION_LIFETIME_SECONDS = 8 * 60 * 60

export type DevSession = { userId: string; clerkOrgId: string }
export type DevSignIn = DevSession & { name: string }

type Env = Record<string, string | undefined>

const USER_ID = /^[A-Za-z0-9_-]{1,64}$/
const CLERK_ORG_ID = /^dev_[a-z0-9-]{1,60}$/
const MIN_SECRET_LENGTH = 32
const MAX_ORG_NAME_LENGTH = 80

/** The signing secret when dev auth is enabled for this runtime, otherwise null. */
export function devAuthSecret(env: Env = process.env): string | null {
  if (env.APP_DEV_AUTH !== "true" || env.NODE_ENV === "production") return null
  const secret = env.APP_DEV_AUTH_SECRET
  return secret && secret.length >= MIN_SECRET_LENGTH ? secret : null
}

function sign(payloadPart: string, secret: string): Buffer {
  return createHmac("sha256", secret).update(payloadPart).digest()
}

export function signDevSession(session: DevSession, secret: string, nowSeconds = Math.floor(Date.now() / 1000)): string {
  const payload = { userId: session.userId, clerkOrgId: session.clerkOrgId, exp: nowSeconds + DEV_SESSION_LIFETIME_SECONDS }
  const payloadPart = Buffer.from(JSON.stringify(payload)).toString("base64url")
  return `${payloadPart}.${sign(payloadPart, secret).toString("base64url")}`
}

function hasValidSignature(payloadPart: string, signaturePart: string, secret: string): boolean {
  const expected = sign(payloadPart, secret)
  const provided = Buffer.from(signaturePart, "base64url")
  return provided.length === expected.length && timingSafeEqual(provided, expected)
}

function parsePayload(payloadPart: string, nowSeconds: number): DevSession | null {
  try {
    const payload: unknown = JSON.parse(Buffer.from(payloadPart, "base64url").toString("utf8"))
    if (typeof payload !== "object" || payload === null) return null
    const { userId, clerkOrgId, exp } = payload as Record<string, unknown>
    if (typeof userId !== "string" || !USER_ID.test(userId)) return null
    if (typeof clerkOrgId !== "string" || !CLERK_ORG_ID.test(clerkOrgId)) return null
    if (typeof exp !== "number" || !Number.isSafeInteger(exp) || exp <= nowSeconds) return null
    return { userId, clerkOrgId }
  } catch {
    return null
  }
}

/** Returns the session for a well-formed, correctly signed, unexpired token; null otherwise. */
export function verifyDevSession(token: string, secret: string, nowSeconds = Math.floor(Date.now() / 1000)): DevSession | null {
  const parts = token.split(".")
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null
  if (!hasValidSignature(parts[0], parts[1], secret)) return null
  return parsePayload(parts[0], nowSeconds)
}

function organizationSlug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "")
}

/** Validates the dev sign-in form; the organization id is derived from the name, never supplied. */
export function parseDevSignIn(userId: unknown, organizationName: unknown): DevSignIn | null {
  if (typeof userId !== "string" || !USER_ID.test(userId)) return null
  if (typeof organizationName !== "string") return null
  const name = organizationName.trim()
  if (name.length < 1 || name.length > MAX_ORG_NAME_LENGTH) return null
  const slug = organizationSlug(name)
  return slug ? { userId, clerkOrgId: `dev_${slug}`, name } : null
}
