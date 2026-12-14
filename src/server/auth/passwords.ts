import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto"
import { promisify } from "node:util"

const scrypt = promisify(scryptCallback)
const KEY_LENGTH = 32

/** Stores a scrypt hash. The password itself is never written. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("base64url")
  const key = (await scrypt(password, salt, KEY_LENGTH)) as Buffer
  return `scrypt$${salt}$${key.toString("base64url")}`
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, salt, encoded] = stored.split("$")
  if (scheme !== "scrypt" || !salt || !encoded) return false
  const expected = Buffer.from(encoded, "base64url")
  if (expected.length === 0) return false
  const actual = (await scrypt(password, salt, expected.length)) as Buffer
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}
