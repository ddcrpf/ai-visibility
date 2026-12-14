import { parseCompetitor } from "../../lib/competitor-entries"
import { getPool } from "../db/pool"
import { createPgRpcClient } from "../db/rpc-client"
import type { StudyDefinition } from "../measurement/analysis/study-definition"
import type { MeasurementTarget } from "../measurement/contracts"
import type { RunCommandResult, RunCommandRpc } from "../measurement/run-command"
import { TARGET_REGISTRY } from "../measurement/targets"
import { resolveTargets } from "../measurement/registry"
import type { SessionIdentity } from "../auth/session"
import { withTenantRead } from "../tenant/tenant-query"
import { createRunForDefinition, REPORT_POLICY } from "./create-run"
import { parseReportInput, type StartReportInput } from "./report-input"

export type { StartReportInput } from "./report-input"

export const MESSAGES = {
  invalid: "Check the brand, questions, cities, language and targets, then try again.",
  "too-large": `Too many answers to collect: questions x AI assistants x cities can be at most ${REPORT_POLICY.maxTasks}. Remove questions or cities.`,
  failed: "The report could not be started. Please try again.",
  "no-eligible-target": "None of the selected AI targets is available right now.",
} as const

export class StartReportError extends Error {
  constructor(readonly code: keyof typeof MESSAGES) {
    super(MESSAGES[code])
  }
}

interface StudyVersionRpc {
  rpc(
    functionName: "create_study_version",
    args: { p_organization_id: string; p_actor_id: string; p_brand_name: string; p_study_name: string; p_definition: StudyDefinition },
  ): Promise<{
    data: { brand_id: string; study_id: string; study_version_id: string }[] | null
    error: { code?: string; message: string } | null
  }>
}

export type StartReportRpc = RunCommandRpc & StudyVersionRpc

export interface StartReportDeps {
  rpc: StartReportRpc
  findRunId: (identity: SessionIdentity, idempotencyKey: string) => Promise<string | null>
  registry: readonly MeasurementTarget[]
}

function findRunIdThroughRls(identity: SessionIdentity, idempotencyKey: string): Promise<string | null> {
  return withTenantRead(identity, async (client) => {
    const result = await client.query<{ id: string }>(
      "select id from public.measurement_runs where organization_id = $1 and idempotency_key = $2",
      [identity.organizationId, idempotencyKey],
    )
    return result.rows[0]?.id ?? null
  })
}

function defaultDeps(): StartReportDeps {
  return { rpc: createPgRpcClient(getPool()) as unknown as StartReportRpc, findRunId: findRunIdThroughRls, registry: TARGET_REGISTRY() }
}

/** Selected keys plus every disabled target, so ineligible targets are recorded in plan.unavailable. */
function withDisabledTargets(input: StartReportInput, registry: readonly MeasurementTarget[]): StartReportInput {
  const disabled = registry.filter((target) => !target.enabled).map((target) => target.key)
  return { ...input, targetKeys: [...new Set([...input.targetKeys, ...disabled])] }
}

function assertEligibleWork(input: StartReportInput, registry: readonly MeasurementTarget[]): void {
  const eligible = resolveTargets(input.targetKeys, registry, input.market, input.language).targets.length
  if (eligible === 0) throw new StartReportError("no-eligible-target")
  if (eligible * input.questions.length * input.cities.length > REPORT_POLICY.maxTasks) throw new StartReportError("too-large")
}

function buildDefinition(input: StartReportInput): StudyDefinition {
  return {
    brand: { id: "brand", name: input.brandName, aliases: input.brandAliases ?? [] },
    competitors: input.competitors.map((entry, index) => ({ id: `c${index + 1}`, ...parseCompetitor(entry) })),
    questions: input.questions.map(({ text, kind, intent, intentId, language }, index) => ({
      id: `q${index + 1}`, text, intentId: intentId ?? `q${index + 1}`, kind,
      ...(intent ? { intent } : {}), ...(language ? { language } : {}),
    })),
    market: input.market,
    language: input.language,
    repetitions: 1,
    targetKeys: input.targetKeys,
    cities: input.cities,
  }
}

async function saveStudyVersion(identity: SessionIdentity, definition: StudyDefinition, rpc: StartReportRpc) {
  const { data, error } = await rpc.rpc("create_study_version", {
    p_organization_id: identity.organizationId,
    p_actor_id: identity.userId,
    p_brand_name: definition.brand.name,
    p_study_name: `${definition.brand.name} report`,
    p_definition: definition,
  })
  const row = data?.[0]
  if (error || !row) throw new Error("Study version creation failed")
  return row
}

async function createRun(identity: SessionIdentity, input: StartReportInput, deps: StartReportDeps, idempotencyKey: string): Promise<RunCommandResult> {
  const definition = buildDefinition(input)
  const saved = await saveStudyVersion(identity, definition, deps.rpc)
  return createRunForDefinition(deps.rpc, {
    organizationId: identity.organizationId, actorId: identity.userId, studyVersionId: saved.study_version_id, brandId: saved.brand_id,
  }, definition, deps.registry, idempotencyKey)
}

/** Idempotent per submissionId: a repeated or racing submission resolves to the one run it created. */
export async function startReport(
  identity: SessionIdentity,
  rawInput: StartReportInput,
  deps: StartReportDeps = defaultDeps(),
): Promise<RunCommandResult> {
  const input = parseReportInput(rawInput, deps.registry)
  if (!input) throw new StartReportError("invalid")
  const idempotencyKey = `report:${input.submissionId}`
  try {
    const existing = await deps.findRunId(identity, idempotencyKey)
    if (existing) return { runId: existing, created: false }
    assertEligibleWork(input, deps.registry)
    return await createRun(identity, withDisabledTargets(input, deps.registry), deps, idempotencyKey)
  } catch (error) {
    if (error instanceof StartReportError) throw error
    const winner = await deps.findRunId(identity, idempotencyKey).catch(() => null)
    if (winner) return { runId: winner, created: false }
    throw new StartReportError("failed")
  }
}
