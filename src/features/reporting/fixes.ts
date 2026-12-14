import type { VisibilityReport } from "./types"

export type MeasurementFix = {
  id: string
  title: string
  detail: string
  rerun: string
}

/** Turns lost buyer questions, and otherwise weak outcomes, into a change the team can publish and remeasure. */
export function measurementFixes(report: Pick<VisibilityReport, "brandName" | "intents" | "outcomes">): MeasurementFix[] {
  const fromQuestions: MeasurementFix[] = []
  for (const intent of report.intents ?? []) {
    const lost = intent.lostQuestion
    if (!lost) continue
    const instead = lost.namedInstead.length > 0 ? lost.namedInstead.join(", ") : "a competitor"
    fromQuestions.push({
      id: `lost-${intent.id}`,
      title: `Publish an answer to “${lost.question}”`,
      detail: `${report.brandName} was absent. The answer named ${instead} instead. A page that answers this in the buyer's words is the change to test.`,
      rerun: "Run the same questions again after the page is live.",
    })
  }
  if (fromQuestions.length > 0) return fromQuestions.slice(0, 5)

  return report.outcomes
    .filter((outcome) => outcome.status !== "strong")
    .slice(0, 5)
    .map((outcome) => ({
      id: outcome.id,
      title: outcome.label,
      detail: `${outcome.summary} ${outcome.interpretation}`,
      rerun: "Publish the missing proof, then run the report again and compare it with this one.",
    }))
}
