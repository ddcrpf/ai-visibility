import { describe, expect, it, vi } from "vitest"
import type { SessionIdentity } from "@/server/auth/session"
import { saveTrackingSchedule } from "@/server/tracking/schedule-settings"

const identity: SessionIdentity = { userId: "user-1", clerkOrgId: "org_1", organizationId: "org-1" }

function rpcReturning(error: { code?: string; message: string } | null) {
  return { rpc: vi.fn(async () => ({ data: [], error })) }
}

describe("saveTrackingSchedule", () => {
  it("saves the session's organization and user with the chosen cadence", async () => {
    const rpc = rpcReturning(null)
    expect(await saveTrackingSchedule(identity, { cadence: "daily", paused: true }, rpc)).toBeNull()
    expect(rpc.rpc).toHaveBeenCalledWith("set_tracking_schedule", {
      p_organization_id: "org-1", p_actor_id: "user-1", p_cadence: "daily", p_paused: true,
    })
  })

  it("refuses an unknown cadence before calling the database", async () => {
    const rpc = rpcReturning(null)
    expect(await saveTrackingSchedule(identity, { cadence: "hourly", paused: false }, rpc)).toBe("invalid")
    expect(await saveTrackingSchedule(identity, { cadence: "weekly", paused: "yes" }, rpc)).toBe("invalid")
    expect(rpc.rpc).not.toHaveBeenCalled()
  })

  it.each([
    ["42501", "not-allowed"], ["P0002", "no-report"], ["08006", "failed"],
  ])("maps database error %s to %s", async (code, expected) => {
    expect(await saveTrackingSchedule(identity, { cadence: "weekly", paused: false }, rpcReturning({ code, message: "x" }))).toBe(expected)
  })
})
