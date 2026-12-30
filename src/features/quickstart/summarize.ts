import type { QuickstartAnswer, QuickstartRunView } from "@/server/measurement/quickstart/read-results"

export type CountRow = {
  city: string
  collectorId: string
  answers: number
  named: number
  recommended: number
  recommendedDecided: number
  unclear: number
  labelled: number
  failed: number
}

export function summarizeQuickstart(run: QuickstartRunView): {
  rows: CountRow[]
  failures: QuickstartAnswer[]
  named: number
  recommended: number
  recommendedDecided: number
  unclear: number
  labelled: number
  answers: number
  brandResultsMissing: boolean
} {
  const groups = new Map<string, CountRow>()
  let brandResultsMissing = false
  for (const answer of run.answers) {
    const city = answer.city ?? "all"
    const key = `${city}::${answer.collectorId}`
    const row = groups.get(key) ?? {
      city, collectorId: answer.collectorId, answers: 0, named: 0, recommended: 0,
      recommendedDecided: 0, unclear: 0, labelled: 0, failed: 0,
    }
    row.answers += 1
    if (answer.error) row.failed += 1
    const known = Boolean(answer.labels) && answer.named !== null && answer.recommended !== null
    if (answer.labels && !known) brandResultsMissing = true
    if (known) {
      row.labelled += 1
      if (answer.named) row.named += 1
      if (answer.recommended === "unclear") row.unclear += 1
      else {
        row.recommendedDecided += 1
        if (answer.recommended === "yes") row.recommended += 1
      }
    }
    groups.set(key, row)
  }
  const rows = [...groups.values()]
  return {
    rows,
    failures: run.answers.filter((answer) => answer.error),
    named: rows.reduce((sum, row) => sum + row.named, 0),
    recommended: rows.reduce((sum, row) => sum + row.recommended, 0),
    recommendedDecided: rows.reduce((sum, row) => sum + row.recommendedDecided, 0),
    unclear: rows.reduce((sum, row) => sum + row.unclear, 0),
    labelled: rows.reduce((sum, row) => sum + row.labelled, 0),
    answers: run.answers.length,
    brandResultsMissing,
  }
}
