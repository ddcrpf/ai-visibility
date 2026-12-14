"use client"

import { useRouter } from "next/navigation"
import { useEffect } from "react"

const POLL_INTERVAL_MS = 3000

/** Re-renders the server component on an interval; renders nothing. */
export function RunPolling() {
  const router = useRouter()
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), POLL_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [router])
  return null
}
