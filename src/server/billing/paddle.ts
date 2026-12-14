import { createHmac, timingSafeEqual } from "node:crypto"

import { PLANS, type PlanId } from "./plans"

type Env = Record<string, string | undefined>

export type PaddleEnvironment = "sandbox" | "production"

export type PaddlePrices = Record<PlanId, string>

export type BillingMode =
  | { kind: "paddle"; environment: PaddleEnvironment; clientToken: string; prices: PaddlePrices }
  | { kind: "simulator" }
  | { kind: "unconfigured" }

const PADDLE_VARIABLES = ["PADDLE_CLIENT_TOKEN", "PADDLE_WEBHOOK_SECRET", "PADDLE_PRICE_ID_STARTER", "PADDLE_PRICE_ID_GROWTH"] as const

/** Paddle client-side tokens start with test_ (sandbox) or live_ (production). The token is the sandbox/live switch. */
export function paddleEnvironment(clientToken: string): PaddleEnvironment | null {
  if (clientToken.startsWith("test_")) return "sandbox"
  if (clientToken.startsWith("live_")) return "production"
  return null
}

/** Price ids look like pri_01... Anything else is a typo that would open an empty checkout. */
function isPriceId(value: string): boolean {
  return /^pri_[a-z0-9]+$/i.test(value)
}

export function paddlePrices(env: Env = process.env): PaddlePrices | null {
  const starter = env.PADDLE_PRICE_ID_STARTER?.trim() ?? ""
  const growth = env.PADDLE_PRICE_ID_GROWTH?.trim() ?? ""
  return isPriceId(starter) && isPriceId(growth) && starter !== growth ? { starter, growth } : null
}

/**
 * Sandbox and live are the same code; the client token prefix switches them. A half-configured Paddle never falls back
 * to the simulator, and the simulator exists only outside production.
 */
export function billingMode(env: Env = process.env): BillingMode {
  const anyPaddle = PADDLE_VARIABLES.some((name) => (env[name]?.trim() ?? "") !== "")
  if (anyPaddle) {
    const clientToken = env.PADDLE_CLIENT_TOKEN?.trim() ?? ""
    const environment = paddleEnvironment(clientToken)
    const prices = paddlePrices(env)
    if (environment && prices && (env.PADDLE_WEBHOOK_SECRET?.trim() ?? "") !== "") {
      return { kind: "paddle", environment, clientToken, prices }
    }
    return { kind: "unconfigured" }
  }
  if (env.NODE_ENV !== "production") return { kind: "simulator" }
  return { kind: "unconfigured" }
}

export function planForPriceId(priceId: string, prices: PaddlePrices): PlanId | null {
  return PLANS.map((plan) => plan.id).find((id) => prices[id] === priceId) ?? null
}

export const WEBHOOK_TOLERANCE_SECONDS = 300

export function signPaddleWebhook(rawBody: string, secret: string, timestamp: number): string {
  const digest = createHmac("sha256", secret).update(`${timestamp}:${rawBody}`).digest("hex")
  return `ts=${timestamp};h1=${digest}`
}

function sameHex(expected: string, provided: string): boolean {
  const a = Buffer.from(expected)
  const b = Buffer.from(provided)
  return a.length === b.length && timingSafeEqual(a, b)
}

/**
 * Paddle-Signature is `ts=<unix seconds>;h1=<hex>`; the HMAC-SHA256 covers `<ts>:<raw body>`. More than one h1 can be sent
 * while a secret is being rotated, so any match passes. A timestamp outside the tolerance (in either direction) fails.
 */
export function verifyPaddleWebhook(
  rawBody: string,
  header: string | null | undefined,
  secret: string,
  options: { nowMs?: number; toleranceSeconds?: number } = {},
): boolean {
  if (!secret || !header) return false
  let timestamp: string | null = null
  const signatures: string[] = []
  for (const part of header.split(";")) {
    const [key, value] = part.split("=", 2)
    if (key?.trim() === "ts" && value) timestamp = value.trim()
    if (key?.trim() === "h1" && value) signatures.push(value.trim())
  }
  if (!timestamp || !/^\d{1,12}$/.test(timestamp) || signatures.length === 0) return false
  const nowSeconds = (options.nowMs ?? Date.now()) / 1000
  const tolerance = options.toleranceSeconds ?? WEBHOOK_TOLERANCE_SECONDS
  if (Math.abs(nowSeconds - Number(timestamp)) > tolerance) return false
  const expected = createHmac("sha256", secret).update(`${timestamp}:${rawBody}`).digest("hex")
  return signatures.some((signature) => sameHex(expected, signature))
}

export type PaddleEventType = "subscription.activated" | "transaction.completed" | "subscription.updated" | "subscription.canceled"

export type PaddleSubscriptionStatus = "active" | "past_due" | "paused" | "cancelled"

export type PaddleEvent = {
  eventId: string
  type: PaddleEventType
  occurredAt: string
  /** Our billing_subscriptions.id and the workspace (organization id), from customData set at checkout. */
  customSubscriptionId: string | null
  customWorkspace: string | null
  paddleSubscriptionId: string | null
  paddleTransactionId: string | null
  paddleCustomerId: string | null
  status: PaddleSubscriptionStatus | null
  periodEnd: string | null
  scheduledCancelAt: string | null
  canceledAt: string | null
  priceIds: string[]
}

const HANDLED: readonly PaddleEventType[] = ["subscription.activated", "transaction.completed", "subscription.updated", "subscription.canceled"]

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function text(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null
}

function isoTime(value: unknown): string | null {
  const raw = text(value)
  return raw !== null && !Number.isNaN(Date.parse(raw)) ? new Date(raw).toISOString() : null
}

function mapStatus(value: unknown, type: PaddleEventType): PaddleSubscriptionStatus | null {
  if (type === "subscription.canceled") return "cancelled"
  if (type === "transaction.completed") return "active"
  switch (value) {
    case "active":
    case "trialing":
      return "active"
    case "past_due":
      return "past_due"
    case "paused":
      return "paused"
    case "canceled":
      return "cancelled"
    default:
      return null
  }
}

/** Returns null for an event this app does not act on, or a body that is not a Paddle event. */
export function parsePaddleEvent(body: unknown): PaddleEvent | null {
  const root = record(body)
  const type = text(root?.event_type)
  if (!root || !type || !(HANDLED as readonly string[]).includes(type)) return null
  const eventId = text(root.event_id)
  const occurredAt = isoTime(root.occurred_at)
  const data = record(root.data)
  if (!eventId || !occurredAt || !data) return null
  const eventType = type as PaddleEventType
  const custom = record(data.custom_data)
  const customSubscriptionId = text(custom?.subscriptionId)
  const customWorkspace = text(custom?.workspace)
  const isTransaction = eventType === "transaction.completed"
  const period = record(data.current_billing_period) ?? record(data.billing_period)
  const items = Array.isArray(data.items) ? data.items : []
  const priceIds = items.flatMap((item) => {
    const entry = record(item)
    const id = text(record(entry?.price)?.id) ?? text(entry?.price_id)
    return id ? [id] : []
  })
  const scheduled = record(data.scheduled_change)
  return {
    eventId,
    type: eventType,
    occurredAt,
    customSubscriptionId: customSubscriptionId && UUID.test(customSubscriptionId) ? customSubscriptionId : null,
    customWorkspace: customWorkspace && UUID.test(customWorkspace) ? customWorkspace : null,
    paddleSubscriptionId: isTransaction ? text(data.subscription_id) : text(data.id),
    paddleTransactionId: isTransaction ? text(data.id) : null,
    paddleCustomerId: text(data.customer_id),
    status: mapStatus(data.status, eventType),
    periodEnd: isoTime(period?.ends_at),
    scheduledCancelAt: text(scheduled?.action) === "cancel" ? isoTime(scheduled?.effective_at) : null,
    canceledAt: eventType === "subscription.canceled" ? isoTime(data.canceled_at) ?? occurredAt : null,
    priceIds,
  }
}

/** The stored subscription row, reduced to what the decision needs. */
export type PaddleRowView = {
  id: string
  organizationId: string
  planId: PlanId
  provider: string
  status: string
  paddleSubscriptionId: string | null
  lastEventAt: string | null
}

export type PaddleDecision =
  | { action: "ignore"; reason: "stale" | "foreign" | "price-mismatch" | "workspace-mismatch" | "simulator" }
  | {
      action: "apply"
      planId: PlanId
      status: PaddleSubscriptionStatus
      periodEnd: string | null
      scheduledCancelAt: string | null
      canceledAt: string | null
    }

/**
 * Decides what a verified event does to a row. Customer-supplied checkout data is not trusted on its own: the workspace
 * must match the row, and the price actually paid for must be the price of the plan the row was opened for.
 */
export function decidePaddleEvent(event: PaddleEvent, row: PaddleRowView, prices: PaddlePrices): PaddleDecision {
  if (row.provider !== "paddle") return { action: "ignore", reason: "simulator" }
  if (event.customWorkspace && event.customWorkspace !== row.organizationId) return { action: "ignore", reason: "workspace-mismatch" }
  if (row.lastEventAt && Date.parse(event.occurredAt) < Date.parse(row.lastEventAt)) return { action: "ignore", reason: "stale" }
  if (event.paddleSubscriptionId && row.paddleSubscriptionId && event.paddleSubscriptionId !== row.paddleSubscriptionId) {
    return { action: "ignore", reason: "foreign" }
  }
  const paidPlans = event.priceIds.map((id) => planForPriceId(id, prices))
  if (event.priceIds.length > 0) {
    // After the first activation a plan change is allowed (subscription.updated); before it, the paid plan must be the one opened.
    const unknown = paidPlans.includes(null)
    const changeAllowed = event.type === "subscription.updated" && row.status !== "pending"
    if (unknown || (!changeAllowed && paidPlans.some((plan) => plan !== row.planId))) return { action: "ignore", reason: "price-mismatch" }
  }
  const planId = event.type === "subscription.updated" && paidPlans[0] ? paidPlans[0] : row.planId
  return {
    action: "apply",
    planId,
    status: event.status ?? "active",
    periodEnd: event.periodEnd,
    scheduledCancelAt: event.scheduledCancelAt,
    canceledAt: event.canceledAt,
  }
}
