import { createLangfuseTelemetry } from "./langfuse"

export type AttemptEvent = {
  runId: string
  organizationId: string
  taskId: string
  attempt: number
  targetKey: string
  model: string | null
  status: "completed" | "failed" | "fenced"
  errorCode: string | null
  durationMs: number
  usage: Record<string, number>
  providerRequestId: string | null
}

export interface Telemetry {
  attempt(event: AttemptEvent): void
  flush(): Promise<void>
}

export const noopTelemetry: Telemetry = {
  attempt() {},
  async flush() {},
}

export function createTelemetry(
  env: Record<string, string | undefined>,
  fetchImpl: typeof fetch = fetch,
): Telemetry {
  const publicKey = env.LANGFUSE_PUBLIC_KEY
  const secretKey = env.LANGFUSE_SECRET_KEY
  if (!publicKey || !secretKey) return noopTelemetry
  const baseUrl = (env.LANGFUSE_BASE_URL || "https://cloud.langfuse.com").replace(/\/+$/, "")
  return createLangfuseTelemetry({ publicKey, secretKey, baseUrl }, fetchImpl)
}
