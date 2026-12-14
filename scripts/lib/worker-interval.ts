const DEFAULT_INTERVAL_MS = 1000
const MIN_INTERVAL_MS = 100
/** Matches the default global_concurrency, so one worker can hold every slot the database grants. */
const DEFAULT_SLOTS = 16
const MAX_SLOTS = 64

/** Parses WORKER_INTERVAL_MS; an unset value means the default, anything else must be an integer of at least 100. */
export function parseWorkerInterval(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") return DEFAULT_INTERVAL_MS
  const value = Number(raw)
  if (!Number.isInteger(value) || value < MIN_INTERVAL_MS) {
    throw new Error(`WORKER_INTERVAL_MS must be an integer of at least ${MIN_INTERVAL_MS}`)
  }
  return value
}

/** Parses WORKER_SLOTS; an unset value means the default, anything else must be an integer from 1 to 64. */
export function parseWorkerSlots(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") return DEFAULT_SLOTS
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 1 || value > MAX_SLOTS) {
    throw new Error(`WORKER_SLOTS must be an integer from 1 to ${MAX_SLOTS}`)
  }
  return value
}
