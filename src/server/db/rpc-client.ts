import type { Pool } from "pg"
import type { RunCommandRpc } from "../measurement/run-command"
import type { WorkerRpcClient } from "../measurement/worker/adapter"
import { withTransaction } from "./pool"

interface ParamSpec {
  name: string
  jsonb?: boolean
}

interface FunctionSpec {
  params: readonly ParamSpec[]
  /** Scalar-returning functions yield { data: value }; the rest yield rows. */
  scalar?: boolean
}

const plain = (name: string): ParamSpec => ({ name })
const json = (name: string): ParamSpec => ({ name, jsonb: true })

const FUNCTIONS: Readonly<Record<string, FunctionSpec>> = {
  claim_measurement_tasks: { params: [plain("p_limit")] },
  reconcile_measurement_work: { params: [plain("p_limit")] },
  evaluate_operational_alerts: { params: [], scalar: true },
  cancel_measurement_run: { params: [plain("p_run_id"), plain("p_organization_id")], scalar: true },
  settle_measurement_attempt: {
    scalar: true,
    params: [
      plain("p_task_id"), plain("p_lease_token"), plain("p_attempt"), plain("p_outcome"), plain("p_error_code"),
      plain("p_retry_after_seconds"), json("p_provenance"), json("p_usage"), json("p_observation"),
    ],
  },
  publish_report_snapshot: {
    scalar: true,
    params: [plain("p_run_id"), plain("p_scoring_version"), plain("p_comparability_key"), json("p_payload")],
  },
  record_snapshot_failure: { params: [plain("p_run_id"), plain("p_reason")], scalar: true },
  record_answer_labels: {
    scalar: true,
    params: [plain("p_task_id"), plain("p_labels_version"), plain("p_model"), json("p_labels")],
  },
  onboard_organization: { params: [plain("p_clerk_org_id"), plain("p_clerk_user_id"), plain("p_name")], scalar: true },
  create_study_version: {
    params: [plain("p_organization_id"), plain("p_actor_id"), plain("p_brand_name"), plain("p_study_name"), json("p_definition")],
  },
  record_billed_provider_cost: {
    scalar: true,
    params: [plain("p_connector_id"), plain("p_day"), plain("p_billed_usd"), plain("p_source")],
  },
  reconcile_provider_costs: { params: [plain("p_from"), plain("p_to")] },
  set_tracking_schedule: { params: [plain("p_organization_id"), plain("p_actor_id"), plain("p_cadence"), plain("p_paused")] },
  due_tracking_runs: { params: [plain("p_limit")] },
  record_tracking_run: { scalar: true, params: [plain("p_organization_id"), plain("p_period"), plain("p_run_id"), plain("p_error")] },
  create_measurement_run: {
    params: [
      plain("p_organization_id"), plain("p_actor_id"), plain("p_study_version_id"), plain("p_idempotency_key"),
      json("p_plan"), json("p_policy"),
    ],
  },
}

type PgRpcClient = WorkerRpcClient & RunCommandRpc
type PgRpcResult = { data: unknown; error: { code?: string; message: string } | null }

function buildCall(name: string, spec: FunctionSpec, args: Record<string, unknown>) {
  const values = spec.params.map(({ name: param, jsonb }) => {
    const value = args[param]
    if (value === undefined || value === null) return null
    return jsonb ? JSON.stringify(value) : value
  })
  const named = spec.params.map(({ name: param, jsonb }, index) => `${param} => $${index + 1}${jsonb ? "::jsonb" : ""}`)
  return { text: `select * from public.${name}(${named.join(", ")})`, values }
}

async function callFunction(pool: Pick<Pool, "connect">, name: string, spec: FunctionSpec, args: Record<string, unknown>) {
  const { text, values } = buildCall(name, spec, args)
  return withTransaction(async (client) => {
    await client.query("set local role service_role")
    return client.query(text, values)
  }, pool)
}

function toError(error: unknown): { code?: string; message: string } {
  const code = typeof (error as { code?: unknown })?.code === "string" ? (error as { code: string }).code : undefined
  return { code, message: error instanceof Error ? error.message : String(error) }
}

/** The pg driver returns timestamptz as Date; the worker contracts expect ISO strings. */
function serializeDates(row: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [key, value instanceof Date ? value.toISOString() : value]))
}

export function createPgRpcClient(pool: Pick<Pool, "connect">): PgRpcClient {
  const rpc = async (name: string, args: Record<string, unknown>): Promise<PgRpcResult> => {
    const spec = Object.hasOwn(FUNCTIONS, name) ? FUNCTIONS[name] : undefined
    if (!spec) return { data: null, error: { message: `RPC ${name} is not allowed` } }
    try {
      const result = await callFunction(pool, name, spec, args)
      const data = spec.scalar ? result.rows[0]?.[name] : result.rows.map(serializeDates)
      return { data, error: null }
    } catch (error) {
      return { data: null, error: toError(error) }
    }
  }
  return { rpc } as unknown as PgRpcClient
}
