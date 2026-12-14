import type { StudyDefinition } from "../measurement/analysis/study-definition"
import type { MeasurementTarget } from "../measurement/contracts"
import { createMeasurementRun, type RunCommandResult, type RunCommandRpc, type RunWorkLimitPolicy } from "../measurement/run-command"
import { createStudyVersion, planStudyRun, type StudyLimits } from "../measurement/study-version"

/**
 * maxTasks bounds questions x targets x cities x repetitions per report: 20 questions x 3 targets x 3 default cities.
 * It stays under the default daily organization quota (200 requests); dispatch_budget is maxTasks x 3 attempts.
 */
export const REPORT_POLICY: RunWorkLimitPolicy = { version: "measurement-limits-v1", maxTasks: 180, maxQuestions: 20, maxRepetitions: 3 }
const LIMITS: StudyLimits = { maxQuestions: REPORT_POLICY.maxQuestions, maxRepetitions: REPORT_POLICY.maxRepetitions, maxTasks: REPORT_POLICY.maxTasks }

/** Must come from the trusted server session or a stored schedule, never from the browser. */
export interface RunOwner {
  organizationId: string
  actorId: string
  studyVersionId: string
  brandId: string
}

/** Plans a saved study version's definition against the registry and creates its run through the idempotent command. */
export function createRunForDefinition(
  rpc: RunCommandRpc,
  owner: RunOwner,
  definition: StudyDefinition,
  registry: readonly MeasurementTarget[],
  idempotencyKey: string,
): Promise<RunCommandResult> {
  const study = createStudyVersion({
    id: owner.studyVersionId,
    organizationId: owner.organizationId,
    brandId: owner.brandId,
    panelVersion: "panel-v1",
    methodVersion: "method-v1",
    market: definition.market,
    language: definition.language,
    repetitions: definition.repetitions,
    targetSelection: definition.targetKeys,
    questions: definition.questions,
    ...(definition.cities ? { cities: definition.cities } : {}),
  }, registry, LIMITS)
  const plan = planStudyRun(study, { runId: crypto.randomUUID(), organizationId: owner.organizationId }, LIMITS)
  return createMeasurementRun(rpc, {
    actorId: owner.actorId,
    organizationId: owner.organizationId,
    studyVersionId: study.id,
    idempotencyKey,
    policy: REPORT_POLICY,
  }, plan)
}
