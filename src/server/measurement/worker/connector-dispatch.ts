import { ConnectorFailure } from "../connector-error"
import { isValidObservation } from "../observation-validation"
import type {
  CollectionLimits, FrozenTarget, MeasurementConnector, MeasurementPlan, MeasurementTask, ProviderUsage, RequestBudget,
} from "../contracts"
import type { DispatchOutcome, FakeDispatcher, LeasedMeasurementTask } from "./adapter"

export const CONNECTOR_LIMITS: CollectionLimits = Object.freeze({
  version: "connector-limits-v1", maxRequests: 1, maxSearchCalls: 5, maxOutputTokens: 8_000, maxRetries: 2,
})

export function connectorsEnabled(env: Partial<Record<string, string | undefined>> = process.env): boolean {
  return env.NODE_ENV !== "test" && env.APP_ENABLE_PROVIDER_CONNECTORS === "true"
}

/**
 * The local fake target is dispatched when APP_FAKE_CONNECTORS=true outside production, even with the provider kill switch
 * off. It makes no network call. Every real target still needs APP_ENABLE_PROVIDER_CONNECTORS=true.
 */
export function fakeTargetEnabled(targetKey: string, env: Partial<Record<string, string | undefined>> = process.env): boolean {
  return targetKey === "fake-web" && env.APP_FAKE_CONNECTORS === "true" && env.NODE_ENV !== "production"
}

const permanentCodes = new Set(["authentication", "policy-denied", "budget-exhausted", "invalid-observation", "connector-unavailable"])

/** Transient codes are retried by the database within its attempt and run budgets; permanent codes are terminal. */
export function classifyConnectorFailure(error: unknown): { errorCode: string; retry: boolean } {
  const errorCode = error instanceof ConnectorFailure ? error.code : "provider-error"
  return { errorCode, retry: !permanentCodes.has(errorCode) }
}

function isUsageCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
}

export function createRequestBudget(limits: CollectionLimits): RequestBudget & { usage(): ProviderUsage } {
  const totals: ProviderUsage = { requests: 0, inputTokens: 0, outputTokens: 0, searchCalls: 0 }
  return {
    limits,
    admitRequest() {
      if (totals.requests >= limits.maxRequests) throw new ConnectorFailure("budget-exhausted", "Request ceiling reached")
      totals.requests += 1
    },
    recordUsage(usage) {
      for (const key of ["inputTokens", "outputTokens", "searchCalls"] as const) {
        const value = usage[key]
        if (value === undefined) continue
        if (!isUsageCount(value)) throw new ConnectorFailure("policy-denied", `Invalid ${key} usage`)
        totals[key] += value
      }
    },
    usage: () => ({ ...totals }),
  }
}

/** Never under-report: keep the larger of transport-recorded and provider-reported usage. */
function mergeUsage(recorded: ProviderUsage, reported: unknown): ProviderUsage {
  if (typeof reported !== "object" || reported === null) return recorded
  const values = reported as Record<string, unknown>
  const pick = (key: "inputTokens" | "outputTokens" | "searchCalls") =>
    isUsageCount(values[key]) ? Math.max(recorded[key], values[key]) : recorded[key]
  return { requests: recorded.requests, inputTokens: pick("inputTokens"), outputTokens: pick("outputTokens"), searchCalls: pick("searchCalls") }
}

function exceedsLimits(usage: ProviderUsage, limits: CollectionLimits): boolean {
  return usage.requests > limits.maxRequests || usage.searchCalls > limits.maxSearchCalls || usage.outputTokens > limits.maxOutputTokens
}

export async function dispatchMeasurementTask(
  leased: LeasedMeasurementTask,
  context: {
    target: FrozenTarget; plan: MeasurementPlan; task: MeasurementTask; connector: MeasurementConnector
    enabled?: boolean; limits?: CollectionLimits
  },
): Promise<DispatchOutcome> {
  const limits = context.limits ?? CONNECTOR_LIMITS
  const provenance = {
    connectorId: context.target.connectorId, connectorVersion: context.target.connectorVersion,
    sourceClass: context.target.sourceClass, model: context.target.model, limits: { ...limits },
  }
  if (!(context.enabled ?? (connectorsEnabled() || fakeTargetEnabled(context.target.key)))) return { ok: false, errorCode: "connector-unavailable", provenance }
  if (
    context.plan.runId !== leased.runId || context.task.targetKey !== leased.targetKey ||
    context.task.questionId !== leased.questionId || context.task.city !== leased.input.city
  ) {
    return { ok: false, errorCode: "policy-denied", provenance }
  }
  if (limits.maxRequests < 1 || leased.attempts > limits.maxRetries + 1) {
    return { ok: false, errorCode: "budget-exhausted", provenance }
  }

  const budget = createRequestBudget(limits)
  let value: unknown
  try {
    value = await context.connector.collect({ plan: context.plan, target: context.target, task: context.task, budget })
  } catch (error) {
    return { ok: false, errorCode: classifyConnectorFailure(error).errorCode, usage: { ...budget.usage() }, provenance }
  }

  const reported = typeof value === "object" && value !== null ? (value as { usage?: unknown }).usage : undefined
  const usage = mergeUsage(budget.usage(), reported)
  const requestId = typeof value === "object" && value !== null ? (value as { providerRequestId?: unknown }).providerRequestId : undefined
  const failedProvenance = typeof requestId === "string" ? { ...provenance, providerRequestId: requestId } : provenance
  const failed = (errorCode: string): DispatchOutcome => ({ ok: false, errorCode, usage: { ...usage }, provenance: failedProvenance })
  if (usage.requests === 0) return failed("policy-denied")
  if (exceedsLimits(usage, limits)) return failed("budget-exhausted")
  if (!isValidObservation(value, { plan: context.plan, target: context.target, task: context.task })) {
    return failed("invalid-observation")
  }
  return {
    ok: true,
    observation: { ...value },
    usage: { ...usage },
    provenance: { ...provenance, providerRequestId: value.providerRequestId, collectedAt: value.collectedAt },
  }
}

export function createConnectorDispatcher(
  resolve: (task: LeasedMeasurementTask) => Promise<{
    target: FrozenTarget; plan: MeasurementPlan; task: MeasurementTask; connector: MeasurementConnector
  } | null>,
  enabled?: boolean,
  limits?: CollectionLimits,
): FakeDispatcher {
  return async (leased) => {
    const context = await resolve(leased)
    if (!context) return { ok: false, errorCode: "connector-unavailable" }
    return dispatchMeasurementTask(leased, { ...context, enabled, limits })
  }
}
