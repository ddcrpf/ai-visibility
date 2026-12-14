import type { Pool, PoolClient } from "pg"

import { getPool, withTransaction } from "../db/pool"
import { decidePaddleEvent, type PaddleDecision, type PaddleEvent, type PaddlePrices, type PaddleRowView } from "./paddle"
import type { PlanId } from "./plans"

export type SubscriptionStatus = "pending" | "active" | "past_due" | "paused" | "cancelled"

export type SubscriptionRow = {
  id: string
  organizationId: string
  planId: PlanId
  status: SubscriptionStatus
  provider: "paddle" | "razorpay" | "development-simulator"
  paddleSubscriptionId: string | null
  paddleTransactionId: string | null
  amountPaise: number
  currentPeriodEnd: string | null
  lastEventAt: string | null
  cancelScheduledAt: string | null
}

class UnknownSubscriptionError extends Error {
  constructor() {
    super("unknown subscription")
  }
}

type QueryClient = Pick<PoolClient, "query">

async function withService<T>(fn: (client: QueryClient) => Promise<T>, source: Pick<Pool, "connect"> = getPool()): Promise<T> {
  return withTransaction(async (client) => {
    await client.query("set local role service_role")
    return fn(client)
  }, source)
}

const STATUSES: readonly SubscriptionStatus[] = ["pending", "active", "past_due", "paused", "cancelled"]

function mapRow(row: Record<string, unknown>): SubscriptionRow {
  const iso = (value: unknown): string | null => (value == null ? null : value instanceof Date ? value.toISOString() : String(value))
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    planId: row.plan_id === "growth" ? "growth" : "starter",
    status: STATUSES.find((status) => status === row.status) ?? "pending",
    provider: row.provider === "development-simulator" ? "development-simulator" : row.provider === "razorpay" ? "razorpay" : "paddle",
    paddleSubscriptionId: row.paddle_subscription_id == null ? null : String(row.paddle_subscription_id),
    paddleTransactionId: row.paddle_transaction_id == null ? null : String(row.paddle_transaction_id),
    amountPaise: Number(row.amount_paise),
    currentPeriodEnd: iso(row.current_period_end),
    lastEventAt: iso(row.last_event_at),
    cancelScheduledAt: iso(row.cancel_scheduled_at),
  }
}

export async function insertPendingSubscription(
  input: { organizationId: string; planId: PlanId; provider: "paddle" | "development-simulator"; amountPaise: number },
  source?: Pick<Pool, "connect">,
): Promise<SubscriptionRow> {
  return withService(async (client) => {
    const result = await client.query(
      `insert into public.billing_subscriptions (organization_id, plan_id, status, provider, amount_paise)
       values ($1, $2, 'pending', $3, $4)
       returning *`,
      [input.organizationId, input.planId, input.provider, input.amountPaise],
    )
    return mapRow(result.rows[0] as Record<string, unknown>)
  }, source)
}

export async function readSubscriptionForOrg(subscriptionId: string, organizationId: string, source?: Pick<Pool, "connect">): Promise<SubscriptionRow | null> {
  return withService(async (client) => {
    const result = await client.query(
      "select * from public.billing_subscriptions where id = $1 and organization_id = $2",
      [subscriptionId, organizationId],
    )
    return result.rows[0] ? mapRow(result.rows[0] as Record<string, unknown>) : null
  }, source)
}

/** The active subscription if there is one, otherwise the newest. Simulated and Paddle rows are both read. */
export async function latestSubscription(organizationId: string, source?: Pick<Pool, "connect">): Promise<SubscriptionRow | null> {
  return withService(async (client) => {
    const result = await client.query(
      `select * from public.billing_subscriptions
       where organization_id = $1
       order by (status = 'active') desc, created_at desc
       limit 1`,
      [organizationId],
    )
    return result.rows[0] ? mapRow(result.rows[0] as Record<string, unknown>) : null
  }, source)
}

/** Statuses that already occupy the workspace: a second checkout would double-charge or leave a stray pending row. */
export const OPEN_SUBSCRIPTION_STATUSES = ["pending", "active", "past_due", "paused"] as const
export type OpenSubscriptionStatus = (typeof OPEN_SUBSCRIPTION_STATUSES)[number]

export function isOpenSubscription<T extends Pick<SubscriptionRow, "status">>(row: T | null | undefined): row is T & { status: OpenSubscriptionStatus } {
  return !!row && (OPEN_SUBSCRIPTION_STATUSES as readonly string[]).includes(row.status)
}

/** The in-force or mid-checkout subscription, if any. Cancelled rows are ignored so a new checkout can start. */
export async function openSubscription(organizationId: string, source?: Pick<Pool, "connect">): Promise<SubscriptionRow | null> {
  return withService(async (client) => {
    const result = await client.query(
      `select * from public.billing_subscriptions
       where organization_id = $1 and status = any($2)
       order by (status = 'active') desc, (status = 'past_due') desc, (status = 'paused') desc, created_at desc
       limit 1`,
      [organizationId, [...OPEN_SUBSCRIPTION_STATUSES]],
    )
    return result.rows[0] ? mapRow(result.rows[0] as Record<string, unknown>) : null
  }, source)
}

/** Development simulator only: marks a pending simulated row active for 30 days. A repeat changes nothing. */
export async function activateSimulatedSubscription(subscriptionId: string, source?: Pick<Pool, "connect">): Promise<"activated" | "already-active" | "missing"> {
  return withService(async (client) => {
    const result = await client.query("select * from public.billing_subscriptions where id = $1 and provider = 'development-simulator' for update", [subscriptionId])
    const row = result.rows[0] ? mapRow(result.rows[0] as Record<string, unknown>) : null
    if (!row) return "missing"
    if (row.status === "active") return "already-active"
    if (row.status !== "pending") return "missing"
    await client.query(
      `update public.billing_subscriptions
       set status = 'active', provider_payment_id = $2, current_period_end = now() + interval '30 days', updated_at = now()
       where id = $1 and status = 'pending'`,
      [row.id, `pay_sim_${row.id.replace(/-/g, "").slice(0, 14)}`],
    )
    return "activated"
  }, source)
}

export type PaddleApplyResult =
  | { result: "applied"; subscriptionId: string }
  | { result: "duplicate" }
  | { result: "ignored"; reason: Extract<PaddleDecision, { action: "ignore" }>["reason"] | "no-subscription-reference" }
  | { result: "retry"; reason: "unknown-subscription" }

const ROW_BY_ID = "select * from public.billing_subscriptions where id = $1 for update"
const ROW_BY_PADDLE = "select * from public.billing_subscriptions where paddle_subscription_id = $1 for update"

function view(row: SubscriptionRow): PaddleRowView {
  return {
    id: row.id, organizationId: row.organizationId, planId: row.planId, provider: row.provider, status: row.status,
    paddleSubscriptionId: row.paddleSubscriptionId, lastEventAt: row.lastEventAt,
  }
}

/**
 * Applies one verified Paddle event exactly once. The event id is recorded in the same transaction as the update, so a
 * crash rolls both back and Paddle's retry is applied again, while a duplicate delivery changes nothing. An event for a
 * subscription this database does not know yet asks for a retry (events can arrive out of order).
 */
export async function applyPaddleEvent(
  event: PaddleEvent,
  prices: PaddlePrices,
  source?: Pick<Pool, "connect">,
): Promise<PaddleApplyResult> {
  return withService(async (client): Promise<PaddleApplyResult> => {
    const claimed = await client.query(
      `insert into app_private.processed_billing_events (event_id, event_type, occurred_at, outcome)
       values ($1, $2, $3, 'applied')
       on conflict (event_id) do nothing
       returning event_id`,
      [event.eventId, event.type, event.occurredAt],
    )
    if (claimed.rows.length === 0) return { result: "duplicate" }

    let found = event.paddleSubscriptionId ? await client.query(ROW_BY_PADDLE, [event.paddleSubscriptionId]) : { rows: [] as unknown[] }
    if (found.rows.length === 0 && event.customSubscriptionId) found = await client.query(ROW_BY_ID, [event.customSubscriptionId])
    const row = found.rows[0] ? mapRow(found.rows[0] as Record<string, unknown>) : null
    if (!row) {
      if (!event.customSubscriptionId && !event.paddleSubscriptionId) {
        await client.query("update app_private.processed_billing_events set outcome = 'ignored' where event_id = $1", [event.eventId])
        return { result: "ignored", reason: "no-subscription-reference" }
      }
      // Throwing rolls the event row back so the retry is processed; the route turns this into a 5xx.
      throw new UnknownSubscriptionError()
    }

    const decision = decidePaddleEvent(event, view(row), prices)
    if (decision.action === "ignore") {
      await client.query(
        "update app_private.processed_billing_events set outcome = 'ignored', subscription_id = $2 where event_id = $1",
        [event.eventId, row.id],
      )
      return { result: "ignored", reason: decision.reason }
    }
    await client.query(
      `update public.billing_subscriptions set
         plan_id = $2,
         status = $3,
         provider_payment_id = coalesce($4, provider_payment_id),
         paddle_subscription_id = coalesce($5, paddle_subscription_id),
         paddle_transaction_id = coalesce($6, paddle_transaction_id),
         paddle_customer_id = coalesce($7, paddle_customer_id),
         current_period_end = coalesce($8::timestamptz, current_period_end),
         cancel_scheduled_at = case when $3 = 'cancelled' then null else $9::timestamptz end,
         canceled_at = coalesce($10::timestamptz, canceled_at),
         last_event_at = $11::timestamptz,
         updated_at = now()
       where id = $1`,
      [
        row.id, decision.planId, decision.status, event.paddleTransactionId, event.paddleSubscriptionId,
        event.paddleTransactionId, event.paddleCustomerId, decision.periodEnd, decision.scheduledCancelAt,
        decision.canceledAt, event.occurredAt,
      ],
    )
    await client.query("update app_private.processed_billing_events set subscription_id = $2 where event_id = $1", [event.eventId, row.id])
    return { result: "applied", subscriptionId: row.id }
  }, source).catch((error: unknown) => {
    if (error instanceof UnknownSubscriptionError) return { result: "retry", reason: "unknown-subscription" } as const
    throw error
  })
}
