import { createHash } from "node:crypto"

import { normalizeAnswer } from "./privacy"

export function hashAnswer(text: string): string {
  return createHash("sha256").update(normalizeAnswer(text)).digest("hex")
}
