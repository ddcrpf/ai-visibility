import { connection } from "next/server"

import { WorkspaceSettingsView, settingsTab } from "@/components/settings/workspace-settings"
import { requireViewer } from "@/server/auth/session"
import { getWorkspaceSettings } from "@/server/settings/workspace-settings"
import { getTrackingState, type TrackingSaveError, type TrackingState } from "@/server/tracking/schedule-settings"

import { submitTrackingSchedule } from "./actions"

type SettingsPageProps = {
  searchParams: Promise<{ section?: string; saved?: string; error?: string }>
}

export default async function SettingsPage({ searchParams }: SettingsPageProps) {
  const params = await searchParams
  await connection()
  const identity = await requireViewer("/settings")
  const settings = identity ? await getWorkspaceSettings(identity) : null
  const tracking: TrackingState = identity ? await getTrackingState(identity) : { hasReport: false, schedule: null }

  return (
    <WorkspaceSettingsView
      defaultTab={settingsTab(params.section)}
      settings={settings}
      preview={identity === null}
      tracking={tracking}
      trackingNotice={trackingNotice(params)}
      trackingAction={submitTrackingSchedule}
    />
  )
}

const SAVE_ERRORS: readonly TrackingSaveError[] = ["invalid", "no-report", "not-allowed", "failed"]

function trackingNotice(params: { saved?: string; error?: string }): TrackingSaveError | "saved" | undefined {
  if (params.saved === "1") return "saved"
  return SAVE_ERRORS.find((code) => code === params.error)
}
