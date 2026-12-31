import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { MeasurementFix } from "@/features/reporting/fixes"
import type { VisibilityReport } from "@/features/reporting/types"

function emptyFixesMessage(report?: Pick<VisibilityReport, "recommendedMeasured" | "labelledAnswers">): string {
  if (!report?.recommendedMeasured) return "Recommendations haven't been measured yet."
  const labelled = report.labelledAnswers
  if (labelled && labelled.labelled < labelled.total) {
    return "Recommendations are only partly labelled, so this list is incomplete."
  }
  return "This report has no lost question and no weak outcome to turn into a change."
}

export function FixesCard({
  fixes,
  report,
}: {
  fixes: MeasurementFix[]
  report?: Pick<VisibilityReport, "recommendedMeasured" | "labelledAnswers">
}) {
  const partial = Boolean(report?.recommendedMeasured && report.labelledAnswers && report.labelledAnswers.labelled < report.labelledAnswers.total)
  return (
    <Card>
      <CardHeader>
        <CardTitle>What to change</CardTitle>
        <CardDescription>Each item is a page to publish. The next run is how you know whether it worked.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {partial && fixes.length > 0 && (
          <p className="text-sm text-muted-foreground">Recommendations are only partly labelled, so this list is incomplete.</p>
        )}
        {fixes.length === 0 ? (
          <p className="text-sm text-muted-foreground">{emptyFixesMessage(report)}</p>
        ) : fixes.map((fix) => (
          <article key={fix.id} className="rounded-lg border p-4">
            <h3 className="font-medium break-words">{fix.title}</h3>
            <p className="mt-2 text-sm leading-relaxed break-words text-muted-foreground">{fix.detail}</p>
            <p className="mt-2 text-sm">{fix.rerun}</p>
          </article>
        ))}
      </CardContent>
    </Card>
  )
}
