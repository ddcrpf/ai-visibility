import type {
  CollectionInput,
  LocalRunResult,
  LocalTaskResult,
  MeasurementConnector,
  MeasurementPlan,
  MeasurementTask,
} from "./contracts"
import { ConnectorFailure } from "./connector-error"
import { isValidObservation } from "./observation-validation"

async function collectTask(
  plan: MeasurementPlan,
  task: MeasurementTask,
  connectors: ReadonlyMap<string, MeasurementConnector>,
): Promise<LocalTaskResult> {
  const target = plan.targets.find((candidate) => candidate.key === task.targetKey)
  if (!target) return { taskKey: task.key, status: "failed", errorCode: "connector-unavailable" }
  const connector = connectors.get(target.connectorId)
  if (!connector) return { taskKey: task.key, status: "failed", errorCode: "connector-unavailable" }

  const input: CollectionInput = { plan, target, task }
  try {
    const observation = await connector.collect(input)
    if (!isValidObservation(observation, input)) {
      return { taskKey: task.key, status: "failed", errorCode: "invalid-observation" }
    }
    return { taskKey: task.key, status: "completed", observation }
  } catch (error) {
    const errorCode = error instanceof ConnectorFailure ? error.code : "provider-error"
    return { taskKey: task.key, status: "failed", errorCode }
  }
}

export async function executeLocalPlan(
  plan: MeasurementPlan,
  connectors: readonly MeasurementConnector[],
  options: { maxConcurrency?: number } = {},
): Promise<LocalRunResult> {
  const maxConcurrency = options.maxConcurrency ?? 1
  if (!Number.isSafeInteger(maxConcurrency) || maxConcurrency < 1) {
    throw new Error("Concurrency limit must be a positive integer")
  }
  const byId = new Map<string, MeasurementConnector>()
  for (const connector of connectors) {
    if (byId.has(connector.id)) throw new Error(`Duplicate connector ID: ${connector.id}`)
    byId.set(connector.id, connector)
  }

  const results: LocalTaskResult[] = new Array(plan.tasks.length)
  let nextIndex = 0
  await Promise.all(
    Array.from({ length: Math.min(maxConcurrency, plan.tasks.length) }, async () => {
      while (nextIndex < plan.tasks.length) {
        const index = nextIndex++
        results[index] = await collectTask(plan, plan.tasks[index], byId)
      }
    }),
  )

  const completed = results.filter((result) => result.status === "completed").length
  const status = completed === 0
    ? "failed"
    : completed === results.length && plan.unavailable.length === 0
      ? "completed"
      : "partial"
  return { status, tasks: results, unavailable: plan.unavailable }
}
