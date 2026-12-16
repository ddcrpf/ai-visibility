import { describe, expect, it } from "vitest"

import { agreementByLabel, cohensKappa, exportForLabelling, readLabelledSheet, toLabellingCsv, type LabelledAnswer } from "@/server/measurement/analysis/judge-agreement"

const rows: LabelledAnswer[] = [
  { rowId: "1", surface: "openai", city: "mumbai", question: "q", need: "oily", brand: "Northstar", answer: "a", judge: { recommended: "yes" }, human: { recommended: "yes" } },
  { rowId: "2", surface: "openai", city: "delhi", question: "q", need: "oily", brand: "Northstar", answer: "b", judge: { recommended: "no" }, human: { recommended: "yes" } },
  { rowId: "3", surface: "openai", city: "mumbai", question: "q", need: "oily", brand: "Harbor", answer: "c", judge: { recommended: "no" }, human: { recommended: "no" } },
  { rowId: "4", surface: "openai", city: "delhi", question: "q", need: "oily", brand: "Harbor", answer: "d", judge: { recommended: "no" }, human: { recommended: "no" } },
]

describe("judge agreement", () => {
  it("computes Cohen's kappa per label", () => {
    expect(cohensKappa([["yes", "yes"], ["yes", "no"], ["no", "no"], ["no", "no"]])).toBeCloseTo(0.5)
    const recommended = agreementByLabel(rows).find((item) => item.label === "recommended")
    expect(recommended).toMatchObject({ n: 4, agreed: 3 })
    expect(recommended?.kappa).toBeCloseTo(0.5)
  })

  it("exports a blank human sheet and reads it back", () => {
    const exported = exportForLabelling(rows, 2)
    expect(exported).toHaveLength(2)
    expect(exported[0]?.human).toEqual({})
    const csv = toLabellingCsv(exported.map((row, index) => ({ ...row, human: { recommended: index === 0 ? "yes" : "no" } })))
    const read = readLabelledSheet(csv)
    expect(read.map((row) => row.human?.recommended)).toEqual(["yes", "no"])
    expect(read[0]?.judge.recommended).toBe("yes")
  })
})
