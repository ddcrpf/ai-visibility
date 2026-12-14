import { afterEach, describe, expect, it, vi } from "vitest"

import {
  billingMode,
  decidePaddleEvent,
  paddleEnvironment,
  parsePaddleEvent,
  signPaddleWebhook,
  verifyPaddleWebhook,
  type PaddleRowView,
} from "@/server/billing/paddle"
import { startSubscriptionCheckout } from "@/server/billing/checkout"
import { applyPaddleEvent } from "@/server/billing/subscriptions"

const secret = "pdl_ntfset_test_secret"
const prices = { starter: "pri_starter1", growth: "pri_growth1" }
const subscriptionId = "11111111-1111-4111-8111-111111111111"
const workspace = "22222222-2222-4222-8222-222222222222"
const now = Date.parse("2026-12-04T10:00:00Z")
const nowSeconds = Math.floor(now / 1000)

const paddleEnv = {
  PADDLE_CLIENT_TOKEN: "test_abc123",
  PADDLE_WEBHOOK_SECRET: secret,
  PADDLE_PRICE_ID_STARTER: prices.starter,
  PADDLE_PRICE_ID_GROWTH: prices.growth,
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
  vi.doUnmock("@/server/billing/subscriptions")
})

describe("billing mode", () => {
  it("uses the client token prefix as the sandbox/live switch and never simulates in production", () => {
    expect(billingMode({ ...paddleEnv, NODE_ENV: "production" })).toEqual({
      kind: "paddle", environment: "sandbox", clientToken: "test_abc123", prices,
    })
    expect(billingMode({ ...paddleEnv, PADDLE_CLIENT_TOKEN: "live_abc123", NODE_ENV: "production" })).toMatchObject({ kind: "paddle", environment: "production" })
    expect(paddleEnvironment("pdl_other")).toBeNull()
    expect(billingMode({ NODE_ENV: "development" })).toEqual({ kind: "simulator" })
    expect(billingMode({ NODE_ENV: "production" })).toEqual({ kind: "unconfigured" })
  })

  it("treats a half-configured Paddle as unconfigured instead of falling back to the simulator", () => {
    expect(billingMode({ ...paddleEnv, PADDLE_WEBHOOK_SECRET: "", NODE_ENV: "development" })).toEqual({ kind: "unconfigured" })
    expect(billingMode({ ...paddleEnv, PADDLE_PRICE_ID_GROWTH: "not-a-price", NODE_ENV: "development" })).toEqual({ kind: "unconfigured" })
    expect(billingMode({ ...paddleEnv, PADDLE_PRICE_ID_GROWTH: prices.starter, NODE_ENV: "development" })).toEqual({ kind: "unconfigured" })
    expect(billingMode({ ...paddleEnv, PADDLE_CLIENT_TOKEN: "sk_wrong", NODE_ENV: "development" })).toEqual({ kind: "unconfigured" })
  })
})

describe("webhook signature", () => {
  const body = JSON.stringify({ event_id: "evt_1", event_type: "transaction.completed" })

  it("accepts a valid signature over the raw body", () => {
    const header = signPaddleWebhook(body, secret, nowSeconds)
    expect(header).toMatch(/^ts=\d+;h1=[0-9a-f]{64}$/)
    expect(verifyPaddleWebhook(body, header, secret, { nowMs: now })).toBe(true)
  })

  it("accepts any of several h1 values during secret rotation", () => {
    const valid = signPaddleWebhook(body, secret, nowSeconds)
    const rotated = `${valid};h1=${"0".repeat(64)}`
    expect(verifyPaddleWebhook(body, rotated, secret, { nowMs: now })).toBe(true)
  })

  it("rejects a tampered body, the wrong secret, a malformed or missing header", () => {
    const header = signPaddleWebhook(body, secret, nowSeconds)
    expect(verifyPaddleWebhook(`${body} `, header, secret, { nowMs: now })).toBe(false)
    expect(verifyPaddleWebhook(body, header, "other", { nowMs: now })).toBe(false)
    expect(verifyPaddleWebhook(body, header.replace(/h1=./, "h1=0"), secret, { nowMs: now })).toBe(false)
    expect(verifyPaddleWebhook(body, "h1=abcd", secret, { nowMs: now })).toBe(false)
    expect(verifyPaddleWebhook(body, `ts=${nowSeconds}`, secret, { nowMs: now })).toBe(false)
    expect(verifyPaddleWebhook(body, "", secret, { nowMs: now })).toBe(false)
    expect(verifyPaddleWebhook(body, null, secret, { nowMs: now })).toBe(false)
    expect(verifyPaddleWebhook(body, header, "", { nowMs: now })).toBe(false)
  })

  it("rejects a stale or future timestamp even when the signature is otherwise valid", () => {
    const stale = signPaddleWebhook(body, secret, nowSeconds - 301)
    const future = signPaddleWebhook(body, secret, nowSeconds + 301)
    expect(verifyPaddleWebhook(body, stale, secret, { nowMs: now })).toBe(false)
    expect(verifyPaddleWebhook(body, future, secret, { nowMs: now })).toBe(false)
    expect(verifyPaddleWebhook(body, signPaddleWebhook(body, secret, nowSeconds - 299), secret, { nowMs: now })).toBe(true)
    expect(verifyPaddleWebhook(body, stale, secret, { nowMs: now, toleranceSeconds: 600 })).toBe(true)
  })

  it("does not accept a signature whose timestamp was changed after signing", () => {
    const header = signPaddleWebhook(body, secret, nowSeconds - 1000)
    const replayed = header.replace(/ts=\d+/, `ts=${nowSeconds}`)
    expect(verifyPaddleWebhook(body, replayed, secret, { nowMs: now })).toBe(false)
  })
})

function transactionCompleted(over: Record<string, unknown> = {}) {
  return {
    event_id: "evt_txn_1",
    event_type: "transaction.completed",
    occurred_at: "2026-12-04T09:59:00Z",
    data: {
      id: "txn_01",
      status: "completed",
      subscription_id: "sub_01",
      customer_id: "ctm_01",
      custom_data: { subscriptionId, workspace },
      billing_period: { starts_at: "2026-12-04T09:59:00Z", ends_at: "2027-01-04T09:59:00Z" },
      items: [{ price: { id: prices.growth } }],
      ...over,
    },
  }
}

function subscriptionEvent(type: string, data: Record<string, unknown> = {}, occurredAt = "2026-12-04T09:59:30Z", id = "evt_sub_1") {
  return {
    event_id: id,
    event_type: type,
    occurred_at: occurredAt,
    data: {
      id: "sub_01",
      status: "active",
      customer_id: "ctm_01",
      custom_data: { subscriptionId, workspace },
      current_billing_period: { starts_at: "2026-12-04T09:59:00Z", ends_at: "2027-01-04T09:59:00Z" },
      items: [{ price: { id: prices.growth } }],
      ...data,
    },
  }
}

describe("event parsing", () => {
  it("reads a completed transaction", () => {
    expect(parsePaddleEvent(transactionCompleted())).toEqual({
      eventId: "evt_txn_1",
      type: "transaction.completed",
      occurredAt: "2026-12-04T09:59:00.000Z",
      customSubscriptionId: subscriptionId,
      customWorkspace: workspace,
      paddleSubscriptionId: "sub_01",
      paddleTransactionId: "txn_01",
      paddleCustomerId: "ctm_01",
      status: "active",
      periodEnd: "2027-01-04T09:59:00.000Z",
      scheduledCancelAt: null,
      canceledAt: null,
      priceIds: [prices.growth],
    })
  })

  it("maps subscription statuses and a scheduled cancellation", () => {
    expect(parsePaddleEvent(subscriptionEvent("subscription.updated", { status: "past_due" }))?.status).toBe("past_due")
    expect(parsePaddleEvent(subscriptionEvent("subscription.updated", { status: "trialing" }))?.status).toBe("active")
    const scheduled = parsePaddleEvent(subscriptionEvent("subscription.updated", { scheduled_change: { action: "cancel", effective_at: "2027-01-04T09:59:00Z" } }))
    expect(scheduled?.scheduledCancelAt).toBe("2027-01-04T09:59:00.000Z")
    const canceled = parsePaddleEvent(subscriptionEvent("subscription.canceled", { status: "canceled", canceled_at: "2026-12-20T00:00:00Z" }))
    expect(canceled).toMatchObject({ status: "cancelled", canceledAt: "2026-12-20T00:00:00.000Z", paddleSubscriptionId: "sub_01" })
  })

  it("ignores events the app does not act on and malformed bodies, and drops a malformed custom id", () => {
    expect(parsePaddleEvent({ ...transactionCompleted(), event_type: "customer.created" })).toBeNull()
    expect(parsePaddleEvent({ event_type: "transaction.completed" })).toBeNull()
    expect(parsePaddleEvent("nope")).toBeNull()
    expect(parsePaddleEvent(transactionCompleted({ custom_data: { subscriptionId: "'; drop table" } }))?.customSubscriptionId).toBeNull()
  })
})

const row: PaddleRowView = {
  id: subscriptionId, organizationId: workspace, planId: "growth", provider: "paddle", status: "pending", paddleSubscriptionId: null, lastEventAt: null,
}

describe("event decisions", () => {
  const completed = parsePaddleEvent(transactionCompleted())!

  it("activates a pending row with the period end taken from the event", () => {
    expect(decidePaddleEvent(completed, row, prices)).toEqual({
      action: "apply", planId: "growth", status: "active", periodEnd: "2027-01-04T09:59:00.000Z", scheduledCancelAt: null, canceledAt: null,
    })
  })

  it("refuses to activate a plan the customer did not pay for", () => {
    const cheap = parsePaddleEvent(transactionCompleted({ items: [{ price: { id: prices.starter } }] }))!
    expect(decidePaddleEvent(cheap, row, prices)).toEqual({ action: "ignore", reason: "price-mismatch" })
    const unknown = parsePaddleEvent(transactionCompleted({ items: [{ price: { id: "pri_other" } }] }))!
    expect(decidePaddleEvent(unknown, row, prices)).toEqual({ action: "ignore", reason: "price-mismatch" })
  })

  it("refuses a row from another workspace and a simulator row", () => {
    const other = parsePaddleEvent(transactionCompleted({ custom_data: { subscriptionId, workspace: "33333333-3333-4333-8333-333333333333" } }))!
    expect(decidePaddleEvent(other, row, prices)).toEqual({ action: "ignore", reason: "workspace-mismatch" })
    expect(decidePaddleEvent(completed, { ...row, provider: "development-simulator" }, prices)).toEqual({ action: "ignore", reason: "simulator" })
  })

  it("ignores an older event and a different Paddle subscription", () => {
    expect(decidePaddleEvent(completed, { ...row, status: "active", lastEventAt: "2026-12-04T10:00:00.000Z" }, prices)).toEqual({ action: "ignore", reason: "stale" })
    expect(decidePaddleEvent(completed, { ...row, status: "active", paddleSubscriptionId: "sub_99" }, prices)).toEqual({ action: "ignore", reason: "foreign" })
  })

  it("lets an active subscription change plan, but not a pending one", () => {
    const upgrade = parsePaddleEvent(subscriptionEvent("subscription.updated", { items: [{ price: { id: prices.growth } }] }))!
    expect(decidePaddleEvent(upgrade, { ...row, planId: "starter", status: "active", paddleSubscriptionId: "sub_01" }, prices)).toMatchObject({ action: "apply", planId: "growth" })
    expect(decidePaddleEvent(upgrade, { ...row, planId: "starter", status: "pending" }, prices)).toEqual({ action: "ignore", reason: "price-mismatch" })
  })

  it("moves an active subscription to past_due and then cancelled", () => {
    const active = { ...row, status: "active", paddleSubscriptionId: "sub_01", lastEventAt: "2026-12-04T09:59:00.000Z" }
    expect(decidePaddleEvent(parsePaddleEvent(subscriptionEvent("subscription.updated", { status: "past_due" }))!, active, prices)).toMatchObject({ status: "past_due" })
    expect(decidePaddleEvent(parsePaddleEvent(subscriptionEvent("subscription.canceled", { status: "canceled" }))!, active, prices)).toMatchObject({ status: "cancelled" })
  })
})

/** A small in-memory stand-in for the three statements applyPaddleEvent runs, so ordering and idempotency are exercised. */
function fakePool(initial: Record<string, unknown>) {
  const events = new Map<string, { outcome: string }>()
  const state = { row: { ...initial } as Record<string, unknown>, updates: 0 }
  const client = {
    async query(sql: string, params: unknown[] = []) {
      const text = sql.replace(/\s+/g, " ").trim()
      if (text === "begin" || text === "commit" || text === "rollback" || text.startsWith("set local role")) return { rows: [] }
      if (text.startsWith("insert into app_private.processed_billing_events")) {
        const id = String(params[0])
        if (events.has(id)) return { rows: [] }
        events.set(id, { outcome: "applied" })
        return { rows: [{ event_id: id }] }
      }
      if (text.startsWith("select * from public.billing_subscriptions where paddle_subscription_id")) {
        return { rows: state.row.paddle_subscription_id === params[0] ? [state.row] : [] }
      }
      if (text.startsWith("select * from public.billing_subscriptions where id")) {
        return { rows: state.row.id === params[0] ? [state.row] : [] }
      }
      if (text.startsWith("update app_private.processed_billing_events set outcome")) {
        events.set(String(params[0]), { outcome: "ignored" })
        return { rows: [] }
      }
      if (text.startsWith("update app_private.processed_billing_events set subscription_id")) return { rows: [] }
      if (text.startsWith("update public.billing_subscriptions set")) {
        state.updates += 1
        const [, plan, status, payment, paddleSub, paddleTxn, customer, periodEnd, cancelAt, canceledAt, lastEvent] = params
        state.row = {
          ...state.row, plan_id: plan, status,
          provider_payment_id: payment ?? state.row.provider_payment_id,
          paddle_subscription_id: paddleSub ?? state.row.paddle_subscription_id,
          paddle_transaction_id: paddleTxn ?? state.row.paddle_transaction_id,
          paddle_customer_id: customer ?? state.row.paddle_customer_id,
          current_period_end: periodEnd ?? state.row.current_period_end,
          cancel_scheduled_at: status === "cancelled" ? null : cancelAt,
          canceled_at: canceledAt ?? state.row.canceled_at,
          last_event_at: lastEvent,
        }
        return { rows: [] }
      }
      throw new Error(`unexpected query: ${text}`)
    },
    release: () => undefined,
  }
  return { pool: { connect: async () => client } as never, state, events }
}

const pendingRow = { id: subscriptionId, organization_id: workspace, plan_id: "growth", status: "pending", provider: "paddle", amount_paise: 200_000 }

describe("applying events", () => {
  it("activates once, records the Paddle ids, and treats a repeated delivery as a duplicate", async () => {
    const { pool, state, events } = fakePool(pendingRow)
    const event = parsePaddleEvent(transactionCompleted())!
    await expect(applyPaddleEvent(event, prices, pool)).resolves.toEqual({ result: "applied", subscriptionId })
    expect(state.row).toMatchObject({
      status: "active", paddle_subscription_id: "sub_01", paddle_transaction_id: "txn_01", paddle_customer_id: "ctm_01",
      current_period_end: "2027-01-04T09:59:00.000Z",
    })
    await expect(applyPaddleEvent(event, prices, pool)).resolves.toEqual({ result: "duplicate" })
    expect(state.updates).toBe(1)
    expect(events.get("evt_txn_1")?.outcome).toBe("applied")
  })

  it("handles subscription.activated after transaction.completed without moving the period backwards", async () => {
    const { pool, state } = fakePool(pendingRow)
    await applyPaddleEvent(parsePaddleEvent(transactionCompleted())!, prices, pool)
    const activated = parsePaddleEvent(subscriptionEvent("subscription.activated", {}, "2026-12-04T09:59:30Z", "evt_act"))!
    await expect(applyPaddleEvent(activated, prices, pool)).resolves.toMatchObject({ result: "applied" })
    expect(state.row.status).toBe("active")
  })

  it("applies updates and cancellation, and ignores an older event that arrives late", async () => {
    const { pool, state } = fakePool(pendingRow)
    await applyPaddleEvent(parsePaddleEvent(transactionCompleted())!, prices, pool)
    await applyPaddleEvent(parsePaddleEvent(subscriptionEvent("subscription.updated", { scheduled_change: { action: "cancel", effective_at: "2027-01-04T09:59:00Z" } }, "2026-12-10T00:00:00Z", "evt_upd"))!, prices, pool)
    expect(state.row).toMatchObject({ status: "active", cancel_scheduled_at: "2027-01-04T09:59:00.000Z" })
    await applyPaddleEvent(parsePaddleEvent(subscriptionEvent("subscription.canceled", { status: "canceled", canceled_at: "2026-12-20T00:00:00Z" }, "2026-12-20T00:00:00Z", "evt_cancel"))!, prices, pool)
    expect(state.row).toMatchObject({ status: "cancelled", cancel_scheduled_at: null })
    const late = parsePaddleEvent(subscriptionEvent("subscription.updated", { status: "active" }, "2026-12-15T00:00:00Z", "evt_late"))!
    await expect(applyPaddleEvent(late, prices, pool)).resolves.toEqual({ result: "ignored", reason: "stale" })
    expect(state.row.status).toBe("cancelled")
  })

  it("asks for a retry when the subscription is not recorded yet, and ignores events with no reference", async () => {
    const { pool, events } = fakePool({ ...pendingRow, id: "99999999-9999-4999-8999-999999999999" })
    const unknown = parsePaddleEvent(transactionCompleted())!
    await expect(applyPaddleEvent(unknown, prices, pool)).resolves.toEqual({ result: "retry", reason: "unknown-subscription" })
    const bare = parsePaddleEvent(subscriptionEvent("subscription.updated", { id: undefined, custom_data: {} }, undefined, "evt_bare"))!
    await expect(applyPaddleEvent(bare, prices, pool)).resolves.toEqual({ result: "ignored", reason: "no-subscription-reference" })
    expect(events.get("evt_bare")?.outcome).toBe("ignored")
  })

  it("does not activate a Growth row from a Starter payment", async () => {
    const { pool, state } = fakePool(pendingRow)
    const cheap = parsePaddleEvent(transactionCompleted({ items: [{ price: { id: prices.starter } }] }))!
    await expect(applyPaddleEvent(cheap, prices, pool)).resolves.toEqual({ result: "ignored", reason: "price-mismatch" })
    expect(state.row.status).toBe("pending")
  })
})

describe("checkout start", () => {
  it("opens a pending Paddle row and charges nothing", async () => {
    const insert = vi.fn(async () => ({ id: subscriptionId }))
    const mode = billingMode({ ...paddleEnv, NODE_ENV: "production" })
    const result = await startSubscriptionCheckout({ organizationId: workspace, planId: "growth", mode }, { insertPending: insert })
    expect(result).toMatchObject({ subscriptionId })
    expect(insert).toHaveBeenCalledWith({ organizationId: workspace, planId: "growth", provider: "paddle", amountPaise: 200_000 })
  })

  it("uses the simulator row outside production, and refuses an unknown plan or an unconfigured process", async () => {
    const insert = vi.fn(async () => ({ id: subscriptionId }))
    await startSubscriptionCheckout({ organizationId: workspace, planId: "starter", mode: { kind: "simulator" } }, { insertPending: insert })
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ provider: "development-simulator" }))
    await expect(startSubscriptionCheckout({ organizationId: workspace, planId: "nope", mode: { kind: "simulator" } }, { insertPending: insert })).resolves.toBe("invalid-plan")
    await expect(startSubscriptionCheckout({ organizationId: workspace, planId: "starter", mode: { kind: "unconfigured" } }, { insertPending: insert })).resolves.toBe("unconfigured")
    expect(insert).toHaveBeenCalledTimes(1)
  })
})

describe("webhook route", () => {
  async function load(apply: ReturnType<typeof vi.fn>) {
    vi.doMock("@/server/billing/subscriptions", () => ({ applyPaddleEvent: apply }))
    for (const [key, value] of Object.entries(paddleEnv)) vi.stubEnv(key, value)
    vi.stubEnv("NODE_ENV", "production")
    return (await import("@/app/api/billing/paddle/route")).POST
  }

  function signed(body: string, timestamp = Math.floor(Date.now() / 1000)) {
    return new Request("http://localhost/api/billing/paddle", { method: "POST", body, headers: { "paddle-signature": signPaddleWebhook(body, secret, timestamp) } })
  }

  it("rejects a bad or stale signature before any database call", async () => {
    const apply = vi.fn()
    const POST = await load(apply)
    const body = JSON.stringify(transactionCompleted())
    expect((await POST(new Request("http://localhost/api/billing/paddle", { method: "POST", body, headers: { "paddle-signature": "ts=1;h1=00" } }))).status).toBe(400)
    expect((await POST(new Request("http://localhost/api/billing/paddle", { method: "POST", body }))).status).toBe(400)
    expect((await POST(signed(body, Math.floor(Date.now() / 1000) - 3600))).status).toBe(400)
    expect(apply).not.toHaveBeenCalled()
  })

  it("applies a signed event and answers 200, including for a duplicate", async () => {
    const apply = vi.fn().mockResolvedValueOnce({ result: "applied", subscriptionId }).mockResolvedValueOnce({ result: "duplicate" })
    const POST = await load(apply)
    const body = JSON.stringify(transactionCompleted())
    expect((await POST(signed(body))).status).toBe(200)
    expect((await POST(signed(body))).status).toBe(200)
    expect(apply).toHaveBeenCalledTimes(2)
    expect(apply.mock.calls[0]?.[0]).toMatchObject({ eventId: "evt_txn_1", type: "transaction.completed" })
  })

  it("answers 200 without applying an event type it does not handle", async () => {
    const apply = vi.fn()
    const POST = await load(apply)
    expect((await POST(signed(JSON.stringify({ ...transactionCompleted(), event_type: "customer.updated" })))).status).toBe(200)
    expect(apply).not.toHaveBeenCalled()
  })

  it("asks Paddle to retry for an unknown subscription and on a database failure", async () => {
    const apply = vi.fn().mockResolvedValueOnce({ result: "retry", reason: "unknown-subscription" }).mockRejectedValueOnce(new Error("db down"))
    const POST = await load(apply)
    const body = JSON.stringify(transactionCompleted())
    expect((await POST(signed(body))).status).toBe(409)
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    expect((await POST(signed(body))).status).toBe(500)
  })

  it("refuses to process while billing is not fully configured", async () => {
    const apply = vi.fn()
    const POST = await load(apply)
    vi.stubEnv("PADDLE_PRICE_ID_GROWTH", "")
    expect((await POST(signed(JSON.stringify(transactionCompleted())))).status).toBe(503)
    expect(apply).not.toHaveBeenCalled()
  })
})

describe("run surfaces", () => {
  it("names the targets a run was planned on", async () => {
    const { readSurfaces } = await import("@/server/reports/run-progress")
    expect(readSurfaces([{ key: "google-ai-overview" }, { key: "openai-web-search" }, { key: "custom" }, { nope: 1 }])).toEqual([
      { key: "google-ai-overview", label: "Google AI Overviews (licensed feed)", apiEstimate: false },
      { key: "openai-web-search", label: "ChatGPT model via the OpenAI API (web search)", apiEstimate: true },
      { key: "custom", label: "custom", apiEstimate: false },
    ])
    expect(readSurfaces(null)).toEqual([])
  })
})


describe("second checkout", () => {
  const openRow = {
    id: subscriptionId, organizationId: workspace, planId: "growth" as const, status: "active" as const,
    provider: "paddle" as const, paddleSubscriptionId: "sub_01", paddleTransactionId: "txn_01",
    amountPaise: 200_000, currentPeriodEnd: "2027-01-04T09:59:00.000Z", lastEventAt: null, cancelScheduledAt: null,
  }

  it("refuses a second checkout when a plan is already active, pending, past due or paused", async () => {
    const insert = vi.fn(async () => ({ id: subscriptionId }))
    const mode = { kind: "simulator" as const }
    for (const status of ["active", "pending", "past_due", "paused"] as const) {
      await expect(startSubscriptionCheckout(
        { organizationId: workspace, planId: "starter", mode, existing: { ...openRow, status } },
        { insertPending: insert },
      )).resolves.toBe("already-subscribed")
    }
    expect(insert).not.toHaveBeenCalled()
  })

  it("allows a new checkout after cancellation, and when there is no subscription yet", async () => {
    const insert = vi.fn(async () => ({ id: subscriptionId }))
    const mode = { kind: "simulator" as const }
    await expect(startSubscriptionCheckout(
      { organizationId: workspace, planId: "starter", mode, existing: { ...openRow, status: "cancelled" } },
      { insertPending: insert },
    )).resolves.toMatchObject({ subscriptionId })
    await expect(startSubscriptionCheckout(
      { organizationId: workspace, planId: "starter", mode, existing: null },
      { insertPending: insert },
    )).resolves.toMatchObject({ subscriptionId })
    expect(insert).toHaveBeenCalledTimes(2)
  })
})
