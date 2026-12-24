import { createHash, randomBytes, timingSafeEqual } from "node:crypto"

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

export function createDeleteCode(): string {
  const bytes = randomBytes(18)
  let out = ""
  for (const byte of bytes) out += ALPHABET[byte % ALPHABET.length]
  return `${out.slice(0, 6)}-${out.slice(6, 12)}-${out.slice(12, 18)}`
}

export function hashDeleteCode(code: string): string {
  return createHash("sha256").update(normalizeDeleteCode(code)).digest("hex")
}

export function normalizeDeleteCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "")
}

export function deleteCodeMatches(code: string, hash: string | null): boolean {
  if (!hash) return false
  const actual = Buffer.from(hashDeleteCode(code), "hex")
  const expected = Buffer.from(hash, "hex")
  if (actual.length !== expected.length) return false
  return timingSafeEqual(actual, expected)
}
