import { randomUUID } from "node:crypto"
import type { AttemptEvent, Telemetry } from "./telemetry"

interface LangfuseConfig {
  publicKey: string
  secretKey: string
  baseUrl: string
}

type IngestionItem = { id: string; timestamp: string; type: string; body: Record<string, unknown> }

function item(type: string, body: Record<string, unknown>): IngestionItem {
  return { id: randomUUID(), timestamp: new Date().toISOString(), type, body }
}

function traceItem(event: AttemptEvent): IngestionItem {
  return item("trace-create", { id: event.runId, name: "measurement-run", metadata: { organizationId: event.organizationId } })
}

function generationItem(event: AttemptEvent): IngestionItem {
  const endTime = new Date()
  return item("generation-create", {
    id: `${event.taskId}:${event.attempt}`,
    traceId: event.runId,
    name: "provider-attempt",
    model: event.model,
    startTime: new Date(endTime.getTime() - event.durationMs).toISOString(),
    endTime: endTime.toISOString(),
    usage: { input: event.usage.inputTokens ?? 0, output: event.usage.outputTokens ?? 0 },
    metadata: {
      taskId: event.taskId,
      attempt: event.attempt,
      targetKey: event.targetKey,
      status: event.status,
      errorCode: event.errorCode,
      durationMs: event.durationMs,
      requests: event.usage.requests ?? 0,
      searchCalls: event.usage.searchCalls ?? 0,
      providerRequestId: event.providerRequestId,
    },
  })
}

export function createLangfuseTelemetry(config: LangfuseConfig, fetchImpl: typeof fetch): Telemetry {
  const authorization = `Basic ${Buffer.from(`${config.publicKey}:${config.secretKey}`).toString("base64")}`
  const seenRuns = new Set<string>()
  let queue: IngestionItem[] = []

  return {
    attempt(event) {
      try {
        if (!seenRuns.has(event.runId)) {
          seenRuns.add(event.runId)
          queue.push(traceItem(event))
        }
        queue.push(generationItem(event))
      } catch {
        // Telemetry must never affect settlement.
      }
    },
    async flush() {
      const batch = queue
      queue = []
      if (batch.length === 0) return
      try {
        await fetchImpl(`${config.baseUrl}/api/public/ingestion`, {
          method: "POST",
          headers: { Authorization: authorization, "Content-Type": "application/json" },
          body: JSON.stringify({ batch }),
        })
      } catch {
        // Dropped on failure by design: no retry, no blocking.
      }
    },
  }
}
