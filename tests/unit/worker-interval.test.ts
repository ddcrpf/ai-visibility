import { describe, expect, it } from "vitest"

import { parseWorkerInterval, parseWorkerSlots } from "../../scripts/lib/worker-interval"

describe("parseWorkerInterval", () => {
  it("defaults to one second when unset or blank", () => {
    expect(parseWorkerInterval(undefined)).toBe(1000)
    expect(parseWorkerInterval(" ")).toBe(1000)
  })

  it("accepts an integer of at least 100", () => {
    expect(parseWorkerInterval("100")).toBe(100)
    expect(parseWorkerInterval("2500")).toBe(2500)
  })

  it("rejects values that would busy-loop the worker", () => {
    for (const raw of ["fast", "NaN", "99", "0", "-5", "150.5", "Infinity"]) {
      expect(() => parseWorkerInterval(raw)).toThrow("WORKER_INTERVAL_MS must be an integer of at least 100")
    }
  })
})

describe("parseWorkerSlots", () => {
  it("defaults to the global concurrency cap of 16", () => {
    expect(parseWorkerSlots(undefined)).toBe(16)
    expect(parseWorkerSlots("")).toBe(16)
  })

  it("accepts 1 to 64 slots and rejects anything else", () => {
    expect(parseWorkerSlots("1")).toBe(1)
    expect(parseWorkerSlots("64")).toBe(64)
    for (const raw of ["0", "65", "2.5", "many", "-1"]) {
      expect(() => parseWorkerSlots(raw)).toThrow("WORKER_SLOTS must be an integer from 1 to 64")
    }
  })
})
