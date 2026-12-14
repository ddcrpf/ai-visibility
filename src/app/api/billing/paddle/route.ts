import { billingMode, paddlePrices, parsePaddleEvent, verifyPaddleWebhook } from "@/server/billing/paddle"
import { applyPaddleEvent } from "@/server/billing/subscriptions"

/**
 * Paddle webhook. The signature covers the unmodified body, so the body is read as text before anything parses it.
 * 2xx means "done" (applied, duplicate, or deliberately ignored); a 5xx makes Paddle retry, which is what an event for a
 * subscription we have not recorded yet needs.
 */
export async function POST(request: Request): Promise<Response> {
  const secret = process.env.PADDLE_WEBHOOK_SECRET ?? ""
  const raw = await request.text()
  if (!verifyPaddleWebhook(raw, request.headers.get("paddle-signature"), secret)) return new Response("invalid signature", { status: 400 })
  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    return new Response("invalid body", { status: 400 })
  }
  const event = parsePaddleEvent(body)
  if (!event) return new Response("ignored")
  const prices = paddlePrices()
  if (!prices || billingMode().kind !== "paddle") return new Response("billing not configured", { status: 503 })
  try {
    const outcome = await applyPaddleEvent(event, prices)
    if (outcome.result === "retry") return new Response("unknown subscription", { status: 409 })
    return new Response(outcome.result)
  } catch {
    console.error("paddle webhook failed")
    return new Response("unavailable", { status: 500 })
  }
}
