"use client"

import { useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"

type PaddleCheckoutProps = {
  environment: "sandbox" | "production"
  clientToken: string
  priceId: string
  subscriptionId: string
  workspaceId: string
  /** Paddle shows its own email field when this is empty. */
  customerEmail?: string
}

type PaddleEventData = { name?: string }

type PaddleJs = {
  Environment: { set: (environment: "sandbox") => void }
  Initialize: (options: { token: string; eventCallback?: (event: PaddleEventData) => void }) => void
  Checkout: {
    open: (options: {
      items: Array<{ priceId: string; quantity: number }>
      customData: Record<string, string>
      customer?: { email: string }
      settings?: { displayMode: "overlay"; theme: "light" }
    }) => void
  }
}

declare global {
  interface Window {
    Paddle?: PaddleJs
  }
}

const SCRIPT_URL = "https://cdn.paddle.com/paddle/v2/paddle.js"
const POLL_MS = 3_000
const POLL_LIMIT = 20

function loadPaddle(): Promise<PaddleJs> {
  if (window.Paddle) return Promise.resolve(window.Paddle)
  return new Promise((resolve, reject) => {
    const script = document.createElement("script")
    script.src = SCRIPT_URL
    script.async = true
    script.onload = () => (window.Paddle ? resolve(window.Paddle) : reject(new Error("checkout script failed")))
    script.onerror = () => reject(new Error("checkout script failed"))
    document.body.appendChild(script)
  })
}

/**
 * Opens the Paddle overlay. Paying does not activate anything here: the signed webhook does. After the overlay reports
 * success this page refreshes until the server sees the subscription as active.
 */
export function PaddleCheckout({ environment, clientToken, priceId, subscriptionId, workspaceId, customerEmail }: PaddleCheckoutProps) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const initialised = useRef(false)

  useEffect(() => {
    if (!confirming) return
    let polls = 0
    const timer = window.setInterval(() => {
      polls += 1
      router.refresh()
      if (polls >= POLL_LIMIT) window.clearInterval(timer)
    }, POLL_MS)
    return () => window.clearInterval(timer)
  }, [confirming, router])

  async function pay() {
    setError(null)
    try {
      const paddle = await loadPaddle()
      if (!initialised.current) {
        if (environment === "sandbox") paddle.Environment.set("sandbox")
        paddle.Initialize({
          token: clientToken,
          eventCallback: (event) => {
            if (event.name === "checkout.completed") setConfirming(true)
          },
        })
        initialised.current = true
      }
      paddle.Checkout.open({
        items: [{ priceId, quantity: 1 }],
        customData: { subscriptionId, workspace: workspaceId },
        ...(customerEmail ? { customer: { email: customerEmail } } : {}),
        settings: { displayMode: "overlay", theme: "light" },
      })
    } catch {
      setError("Paddle checkout did not load. Check the connection and try again.")
    }
  }

  return (
    <div className="grid gap-3">
      <Button type="button" onClick={() => void pay()} disabled={confirming}>Pay with Paddle</Button>
      {confirming ? (
        <p role="status" className="text-sm text-muted-foreground">
          Payment received. Waiting for Paddle to confirm it; this page updates by itself. If it does not within a minute, reload it.
        </p>
      ) : null}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    </div>
  )
}
