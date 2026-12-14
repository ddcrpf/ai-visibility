import { createHash } from "node:crypto"
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { gzipSync } from "node:zlib"

/** The file a task's raw response is kept in: the sha256 of its task key, so the name is stable and has no question text. */
export function rawFileName(taskKey: string): string {
  return `${createHash("sha256").update(taskKey).digest("hex").slice(0, 32)}.json.gz`
}

/**
 * Keeps the provider's or vendor's whole response beside the normalised answer (methodology notes 6.1), when a directory
 * is configured. A write error is thrown: an answer whose raw response was promised and not kept must not be scored.
 */
export function keepRaw(dir: string | undefined, taskKey: string, body: unknown): void {
  if (!dir) return
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, rawFileName(taskKey)), gzipSync(JSON.stringify(body)))
}
