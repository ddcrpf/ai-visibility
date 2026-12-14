import type { CollectionInput, MeasurementObservation } from "./contracts"

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isNonnegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
}

function isWebUrl(value: unknown): value is string {
  if (typeof value !== "string") return false
  try {
    const url = new URL(value)
    return url.protocol === "http:" || url.protocol === "https:"
  } catch {
    return false
  }
}

export function isValidObservation(value: unknown, input: CollectionInput): value is MeasurementObservation {
  if (!isRecord(value)) return false
  const { plan, target, task } = input
  if (
    value.taskKey !== task.key ||
    value.targetKey !== target.key ||
    value.connectorId !== target.connectorId ||
    value.connectorVersion !== target.connectorVersion ||
    value.sourceClass !== target.sourceClass ||
    value.model !== target.model ||
    value.market !== plan.market ||
    value.language !== plan.language ||
    value.city !== task.city
  ) return false

  if (typeof value.answerText !== "string" || !value.answerText.trim()) return false
  if (value.returnedModel !== undefined && value.returnedModel !== null && typeof value.returnedModel !== "string") return false
  if (
    typeof value.collectedAt !== "string" ||
    !Number.isFinite(Date.parse(value.collectedAt)) ||
    (value.providerRequestId !== null && typeof value.providerRequestId !== "string")
  ) return false
  if (
    !Array.isArray(value.citations) ||
    !value.citations.every(
      (citation: unknown) =>
        isRecord(citation) && isWebUrl(citation.url) && typeof citation.title === "string",
    )
  ) return false
  if (!isRecord(value.usage)) return false
  return (
    isNonnegativeInteger(value.usage.inputTokens) &&
    isNonnegativeInteger(value.usage.outputTokens) &&
    isNonnegativeInteger(value.usage.searchCalls)
  )
}
