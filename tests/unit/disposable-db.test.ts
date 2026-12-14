import { describe, expect, it } from "vitest"

import { assertDisposableName, createMigratedDatabase, dropDatabase } from "@/server/db/disposable-db"

describe("disposable database names", () => {
  it("accepts every name the tests and scripts create", () => {
    for (const name of [
      "fp_live_report_20261101090000", "n1_replay_123", "n1_races_456", "m2task2_replay_789", "m2task3_burst_1_1730000000000",
      "m3task1_worker_1_1730000000000", "m3task7_snapshot_1_1730000000000", "m7task12_capacity_1_1730000000000", "m7_probe",
    ]) {
      expect(() => assertDisposableName(name)).not.toThrow()
    }
  })

  it("refuses the registered databases and anything outside the disposable pattern", () => {
    for (const name of ["postgres", "fp_mission_20261025", "template1", "fp_", "FP_upper", "fp_x; drop database postgres", "fp_a-b", `fp_${"a".repeat(61)}`]) {
      expect(() => assertDisposableName(name)).toThrow("not a disposable test database")
    }
  })

  it("refuses before running any command", async () => {
    await expect(dropDatabase("postgres")).rejects.toThrow("not a disposable test database")
    await expect(dropDatabase("fp_mission_20261025")).rejects.toThrow("not a disposable test database")
    await expect(createMigratedDatabase("postgres")).rejects.toThrow("not a disposable test database")
  })
})
