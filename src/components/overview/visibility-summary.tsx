import { ArrowRight, Sparkles, TrendingDown, TrendingUp } from "lucide-react"
import Link from "next/link"

import { ReportScope } from "@/components/report/report-scope"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { VisibilityReport } from "@/features/reporting/types"

export function VisibilitySummary({ report }: { report: VisibilityReport }) {
  return (
    <Card className="overflow-hidden bg-card shadow-xs">
      <CardHeader className="border-b bg-[linear-gradient(120deg,#ffffff_35%,#f0efff_100%)] py-5">
        <div className="flex items-center gap-2 text-sm font-medium text-primary">
          <Sparkles className="size-4" aria-hidden="true" />
          API-backed estimate
        </div>
        <CardTitle className="text-xl">{report.brandName}</CardTitle>
        <CardAction>
          <Badge className="bg-white text-foreground shadow-xs" variant="outline">
            {report.kind === "rapid" ? "Estimated report" : "Tracked report"}
          </Badge>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-6 py-2 lg:grid-cols-[220px_1fr] lg:items-center">
        <div>
          <div className="flex items-end gap-3">
            <span className="text-7xl font-semibold tracking-[-0.07em] tabular-nums">{report.score ?? "—"}</span>
            <span className="mb-2 text-lg text-muted-foreground">/ 100</span>
          </div>
          {report.scoreChange !== null && <ScoreChange value={report.scoreChange} />}
        </div>
        <div className="space-y-4">
          <div>
            <p className="text-lg font-medium leading-snug">{report.takeaway}</p>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">{report.explanation}</p>
          </div>
          <ReportScope
            generatedAt={report.generatedAt}
            kind={report.kind}
            questionCount={report.questionCount}
            scope={report.scope}
          />
          {report.outcomes.length > 0 && (
            <Button asChild>
              <Link href="/diagnosis?category=enterprise-trust">
                Review enterprise trust gap
                <ArrowRight data-icon="inline-end" />
              </Link>
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

/** Signed change against the previous comparable report; a drop is not shown as an improvement. */
function ScoreChange({ value }: { value: number }) {
  const Icon = value < 0 ? TrendingDown : TrendingUp
  const tone = value > 0 ? "text-emerald-700" : value < 0 ? "text-red-700" : "text-muted-foreground"
  return (
    <span className={`mt-2 inline-flex items-center gap-1 text-sm font-medium ${tone}`}>
      <Icon className="size-4" aria-hidden="true" />
      {value > 0 ? `+${value}` : value} points since the last comparable report
    </span>
  )
}
