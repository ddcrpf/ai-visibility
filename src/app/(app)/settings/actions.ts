"use server"

import { redirect } from "next/navigation"

import { getSessionIdentity } from "@/server/auth/session"
import { saveTrackingSchedule } from "@/server/tracking/schedule-settings"

export async function submitTrackingSchedule(formData: FormData): Promise<void> {
  const identity = await getSessionIdentity()
  if (!identity) redirect("/sign-in?next=/settings")
  const error = await saveTrackingSchedule(identity, {
    cadence: formData.get("cadence"),
    paused: formData.get("paused") === "on",
  })
  redirect(`/settings?section=tracking&${error ? `error=${error}` : "saved=1"}`)
}
