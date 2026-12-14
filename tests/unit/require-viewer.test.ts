import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }))
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`)
  },
}))

import { requireViewer, sampleReportEnabled } from "@/server/auth/session"

afterEach(() => vi.unstubAllEnvs())

describe("requireViewer", () => {
  it("sends a visitor without a session to sign-in and remembers where they were going", async () => {
    vi.stubEnv("APP_SAMPLE_REPORT", "")
    vi.stubEnv("APP_AUTH_SECRET", "x".repeat(40))
    await expect(requireViewer("/overview")).rejects.toThrow("REDIRECT:/sign-in?next=%2Foverview")
    await expect(requireViewer("/settings")).rejects.toThrow("REDIRECT:/sign-in?next=%2Fsettings")
  })

  it("keeps the signed-out preview only when the sample report is switched on", async () => {
    vi.stubEnv("APP_SAMPLE_REPORT", "true")
    expect(sampleReportEnabled()).toBe(true)
    await expect(requireViewer("/overview")).resolves.toBeNull()
    vi.stubEnv("APP_SAMPLE_REPORT", "false")
    expect(sampleReportEnabled()).toBe(false)
  })
})
