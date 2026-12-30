import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { FixesCard } from "@/components/overview/fixes-card"
import { measurementFixes } from "@/features/reporting/fixes"
import type { VisibilityReport } from "@/features/reporting/types"

const base = {
  brandName: "Northstar",
  intents: [],
  outcomes: [],
} as Pick<VisibilityReport, "brandName" | "intents" | "outcomes">

describe("what to change", () => {
  it("says recommendations have not been measured when the judge is off", () => {
    const report = { ...base, recommendedMeasured: false, labelledAnswers: { labelled: 0, total: 24 } }
    render(<FixesCard fixes={measurementFixes(report)} report={report} />)

    expect(screen.getByText(/recommendations haven't been measured yet/i)).toBeVisible()
    expect(screen.queryByText(/no lost question and no weak outcome/i)).not.toBeInTheDocument()
  })

  it("says the change list is incomplete when only some answers are labelled", () => {
    const report = { ...base, recommendedMeasured: true, labelledAnswers: { labelled: 8, total: 24 } }
    render(<FixesCard fixes={measurementFixes(report)} report={report} />)

    expect(screen.getByText(/list is incomplete/i)).toBeVisible()
    expect(screen.queryByText(/no lost question and no weak outcome/i)).not.toBeInTheDocument()
  })
})
