import { claimMeasurementTasks, dispatchAndSettle, type LeasedMeasurementTask } from "./adapter"
import { flushQuietly, instrumentedDispatch, terminalRunIds, type WorkerTickDeps } from "./runner"

export interface WorkerSlotOptions {
  /** Most provider calls this process holds in flight; the database caps decide how many it is granted. */
  slots: number
  /** How long to wait before claiming again when nothing was claimable and no call has finished. */
  idleMs: number
  shouldStop: () => boolean
  onSettled?: (result: { ok: boolean; accepted: boolean }, task: LeasedMeasurementTask) => void
  onError?: (error: unknown) => void
}

const MAX_SLOTS = 64

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function runTask(deps: WorkerTickDeps, task: LeasedMeasurementTask, options: WorkerSlotOptions): Promise<void> {
  const { dispatcher, rpc } = instrumentedDispatch(deps)
  try {
    const result = await dispatchAndSettle(rpc, dispatcher, task)
    options.onSettled?.(result, task)
    if (deps.afterRunTerminal) {
      for (const runId of await terminalRunIds(deps, [task.taskId])) await deps.afterRunTerminal(runId)
    }
  } catch (error) {
    options.onError?.(error)
  } finally {
    await flushQuietly(deps.telemetry)
  }
}

async function claimFree(deps: WorkerTickDeps, free: number, options: WorkerSlotOptions): Promise<LeasedMeasurementTask[]> {
  if (free < 1) return []
  try {
    return await claimMeasurementTasks(deps.rpc, free)
  } catch (error) {
    options.onError?.(error)
    return []
  }
}

/**
 * Claims as many tasks as there are free slots and dispatches each one independently, claiming again as soon as any
 * call settles. Unlike runWorkerTick, a slow provider call never holds back the slots of calls that already finished.
 * No reconciliation or alert evaluation runs here: the caller runs runMaintenanceTick once per interval.
 */
export async function runWorkerSlots(deps: WorkerTickDeps, options: WorkerSlotOptions): Promise<void> {
  if (!Number.isSafeInteger(options.slots) || options.slots < 1 || options.slots > MAX_SLOTS) {
    throw new Error(`Worker slots must be 1..${MAX_SLOTS}`)
  }
  const running = new Set<Promise<void>>()
  while (!options.shouldStop()) {
    const claimed = await claimFree(deps, options.slots - running.size, options)
    for (const task of claimed) {
      const job: Promise<void> = runTask(deps, task, options).finally(() => running.delete(job))
      running.add(job)
    }
    if (claimed.length === 0 || running.size >= options.slots) await Promise.race([sleep(options.idleMs), ...running])
  }
  await Promise.all(running)
}
