import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

import { parseStudyDefinition } from "@/server/measurement/analysis/study-definition"

const root = join(__dirname, "..", "..")
const fixture: unknown = JSON.parse(readFileSync(join(root, "tests", "fixtures", "study-definition.json"), "utf8"))

/** The pgTAP suite embeds the fixture on the line after its marker so the SQL and TS validators share one input. */
function pgTapFixture(): unknown {
  const lines = readFileSync(join(root, "supabase", "tests", "onboarding_commands.test.sql"), "utf8").split("\n")
  const marker = lines.findIndex((line) => line.includes("-- shared fixture: tests/fixtures/study-definition.json"))
  const literal = /'(\{.*\})'/.exec(lines[marker + 1] ?? "")
  if (marker < 0 || !literal) throw new Error("pgTAP suite does not embed the shared study fixture")
  return JSON.parse(literal[1])
}

describe("shared study definition fixture", () => {
  it("is the exact definition the SQL command accepts in pgTAP", () => {
    expect(pgTapFixture()).toEqual(fixture)
  })

  it("parses with the TypeScript study definition parser", () => {
    expect(parseStudyDefinition(fixture)).toEqual(fixture)
  })

  it("rejects the Unicode-whitespace market the SQL command rejects", () => {
    expect(parseStudyDefinition({ ...(fixture as object), market: " 　﻿" })).toBeNull()
  })
})
