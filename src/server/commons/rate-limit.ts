import { createHmac, randomBytes } from "node:crypto"

type Bucket = { day: string; submit: number; search: number; deleteAttempt: number }

let hmacKey = randomBytes(32)
let hmacDay = utcDay()
const buckets = new Map<string, Bucket>()

function utcDay(now = new Date()): string {
  return now.toISOString().slice(0, 10)
}

function rotateIfNeeded(now = new Date()): void {
  const day = utcDay(now)
  if (day === hmacDay) return
  hmacKey = randomBytes(32)
  hmacDay = day
  buckets.clear()
}

/** HMAC of the IP, held only in process memory. Never written to disk or joined to an answer. */
export function ipHandle(ip: string, now = new Date()): string {
  rotateIfNeeded(now)
  return createHmac("sha256", hmacKey).update(ip).digest("hex")
}

function bucketFor(handle: string, now = new Date()): Bucket {
  const day = utcDay(now)
  const existing = buckets.get(handle)
  if (existing && existing.day === day) return existing
  const created = { day, submit: 0, search: 0, deleteAttempt: 0 }
  buckets.set(handle, created)
  return created
}

export const LIMITS = {
  submitPerDay: 8,
  searchPerDay: 120,
  deletePerDay: 10,
} as const

export function takeSubmit(ip: string, now = new Date()): boolean {
  const bucket = bucketFor(ipHandle(ip, now), now)
  if (bucket.submit >= LIMITS.submitPerDay) return false
  bucket.submit += 1
  return true
}

export function takeSearch(ip: string, now = new Date()): boolean {
  const bucket = bucketFor(ipHandle(ip, now), now)
  if (bucket.search >= LIMITS.searchPerDay) return false
  bucket.search += 1
  return true
}

export function takeDeleteAttempt(ip: string, now = new Date()): boolean {
  const bucket = bucketFor(ipHandle(ip, now), now)
  if (bucket.deleteAttempt >= LIMITS.deletePerDay) return false
  bucket.deleteAttempt += 1
  return true
}

/** Test helper. Production code never reads the map. */
export function resetRateLimitForTests(): void {
  hmacKey = randomBytes(32)
  hmacDay = utcDay()
  buckets.clear()
}

export function rateLimitSnapshotForTests(): { keys: number; handles: string[] } {
  return { keys: buckets.size, handles: [...buckets.keys()] }
}
