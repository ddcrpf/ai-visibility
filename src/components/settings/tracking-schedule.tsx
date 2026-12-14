import { Button } from "@/components/ui/button"
import type { TrackingSaveError, TrackingState } from "@/server/tracking/schedule-settings"

const NOTICES: Record<TrackingSaveError | "saved", string> = {
  saved: "Tracking settings saved.",
  invalid: "Choose weekly or daily tracking.",
  "no-report": "Run a report first; tracking re-runs your latest report.",
  "not-allowed": "Only an owner or admin can change tracking.",
  failed: "Tracking settings could not be saved. Please try again.",
}

const ERRORS: Record<string, string> = {
  "no-eligible-target": "none of the report's AI targets is available",
  "membership-required": "the member who set up tracking no longer has access",
  "invalid-study": "the tracked report could not be read",
  "idempotency-conflict": "the report changed during this period",
  "run-creation-failed": "the run could not be created",
}

type TrackingScheduleProps = {
  state: TrackingState
  action: (formData: FormData) => void | Promise<void>
  notice?: TrackingSaveError | "saved"
}

export function TrackingSchedule({ state, action, notice }: TrackingScheduleProps) {
  const { schedule } = state
  return (
    <div className="space-y-4">
      {notice && (
        <p className={notice === "saved" ? "text-sm text-emerald-700" : "text-sm text-destructive"} role="status">{NOTICES[notice]}</p>
      )}
      {!state.hasReport ? (
        <p className="text-sm text-muted-foreground">Run a report first. Tracking re-runs your latest report on a schedule.</p>
      ) : (
        <form action={action} className="grid gap-4 sm:max-w-md">
          <label className="grid gap-2 text-sm font-medium">
            Cadence
            <select
              className="h-9 rounded-md border bg-transparent px-3 text-sm shadow-xs"
              defaultValue={schedule?.cadence ?? "weekly"}
              name="cadence"
            >
              <option value="weekly">Weekly (Mondays, UTC)</option>
              <option value="daily">Daily (UTC)</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input className="size-4" defaultChecked={schedule?.paused ?? false} name="paused" type="checkbox" />
            Pause tracking
          </label>
          <div><Button type="submit">{schedule ? "Save tracking" : "Start tracking"}</Button></div>
        </form>
      )}
      {schedule && <TrackingStatus lastError={schedule.lastError} lastPeriod={schedule.lastPeriod} paused={schedule.paused} />}
    </div>
  )
}

function TrackingStatus({ lastPeriod, lastError, paused }: { lastPeriod: string | null; lastError: string | null; paused: boolean }) {
  return (
    <div className="space-y-1 text-sm text-muted-foreground">
      <p>{paused ? "Tracking is paused." : `Last tracked period: ${lastPeriod ?? "none yet"}.`}</p>
      {lastError && <p className="text-destructive">Last scheduled run failed: {ERRORS[lastError] ?? lastError}. It is retried automatically.</p>}
    </div>
  )
}
