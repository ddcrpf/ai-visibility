import { ArrowRight, Sparkles, TrendingDown, TrendingUp } from "lucide-react"
import Link from "next/link"

import { ReportScope } from "@/components/report/report-scope"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  JUDGE_UNCHECKED,
  RANGE_EXPLANATION,
  SMALL_COUNT,
  formatIndexPercent,
  formatIndexRange,
} from "@/features/reporting/headline-copy"
import type { AssistantHeadline, VisibilityReport } from "@/features/reporting/types"

export function VisibilitySummary({ report }: { report: VisibilityReport }) {
  const published = report.assistants.filter((assistant) => assistant.status === "published")
  const single = published.length === 1 ? published[0] : null
  const recommended = single?.recommended ?? null
  const showPercent = recommended && recommended.index !== null && recommended.index !== undefined
    && (recommended.decided ?? recommended.answers) >= SMALL_COUNT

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
            {report.sample ? "Sample report" : report.kind === "rapid" ? "Estimated report" : "Tracked report"}
          </Badge>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-6 py-2 lg:grid-cols-[220px_1fr] lg:items-center">
        <div>
          {report.sample ? (
            <SampleHeadline report={report} />
          ) : !report.recommendedMeasured ? (
            <div>
              <p className="text-2xl font-semibold tracking-tight">Recommended: not measured yet</p>
              {report.namedScore !== null && (
                <p className="mt-2 text-sm text-muted-foreground">Named: {namedLabel(report)} (secondary)</p>
              )}
            </div>
          ) : published.length > 1 ? (
            <AssistantScores assistants={published} />
          ) : recommended ? (
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">Recommended</p>
              {showPercent ? (
                <div className="flex items-end gap-3">
                  <span className="text-7xl font-semibold tracking-[-0.07em] tabular-nums">{recommended.score}</span>
                  <span className="mb-2 text-lg text-muted-foreground">/ 100</span>
                </div>
              ) : (
                <p className="text-3xl font-semibold tabular-nums">
                  {recommended.decided ?? recommended.answers} decided labelled answers
                  {recommended.index !== null && recommended.index !== undefined
                    ? ` · index ${formatIndexPercent(recommended.index)}`
                    : ""}
                </p>
              )}
              {recommended.range && (
                <p className="mt-2 text-sm text-muted-foreground">
                  Simulated range {formatIndexRange({ low: recommended.range.low / 100, high: recommended.range.high / 100 })}
                </p>
              )}
              <p className="mt-1 text-sm text-muted-foreground">
                {(recommended.labelled ?? recommended.answers)} labelled
                {recommended.totalAnswers !== undefined ? ` of ${recommended.totalAnswers} answers` : ""}
              </p>
              {single?.named && (
                <p className="mt-2 text-sm">Named: {namedFromSummary(single.named)} (secondary)</p>
              )}
            </div>
          ) : (
            <p className="text-2xl font-semibold">Recommended: not measured yet</p>
          )}
          {report.scoreChange !== null && report.recommendedMeasured && <ScoreChange value={report.scoreChange} />}
        </div>
        <div className="space-y-4">
          <div>
            <p className="text-lg font-medium leading-snug">{report.takeaway}</p>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">{report.explanation}</p>
            {report.judgeHelp && <p className="mt-2 max-w-3xl text-sm leading-6">{report.judgeHelp}</p>}
            {report.recommendedMeasured && (
              <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">{JUDGE_UNCHECKED} {RANGE_EXPLANATION}</p>
            )}
            {report.labelledAnswers && report.labelledAnswers.labelled < report.labelledAnswers.total && (
              <p className="mt-2 text-sm">{report.labelledAnswers.labelled} of {report.labelledAnswers.total} answers are labelled.</p>
            )}
          </div>
          <ReportScope
            generatedAt={report.generatedAt}
            kind={report.kind}
            questionCount={report.questionCount}
            scope={report.scope}
            surfaces={report.surfaces}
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

function namedFromSummary(named: { score: number | null; answers: number }): string {
  if (named.score === null) return "—"
  if (named.answers < SMALL_COUNT) return `${Math.round((named.score / 100) * named.answers)} of ${named.answers}`
  return String(named.score)
}

function namedLabel(report: VisibilityReport): string {
  const named = report.assistants.find((assistant) => assistant.status === "published")?.named
  if (named) return namedFromSummary(named)
  return report.namedScore === null ? "—" : String(report.namedScore)
}

function SampleHeadline({ report }: { report: VisibilityReport }) {
  return (
    <div>
      <p className="text-2xl font-semibold tracking-tight">Recommended: not measured yet</p>
      <p className="mt-2 text-sm text-muted-foreground">This is a sample, not a measurement.</p>
      {report.namedScore !== null && (
        <p className="mt-2 text-sm text-muted-foreground">Sample named figure: {report.namedScore}</p>
      )}
    </div>
  )
}

function AssistantScores({ assistants }: { assistants: AssistantHeadline[] }) {
  return (
    <ul className="space-y-3">
      {assistants.map((assistant) => (
        <li key={assistant.targetKey}>
          <p className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">{assistant.label}</p>
          {assistant.recommended ? (
            <>
              <p className="text-2xl font-semibold tabular-nums">
                Recommended {assistant.recommended.index === null || assistant.recommended.index === undefined
                  ? "—"
                  : (assistant.recommended.decided ?? assistant.recommended.answers) < SMALL_COUNT
                    ? `${assistant.recommended.decided ?? assistant.recommended.answers} decided`
                    : assistant.recommended.score}
              </p>
              {assistant.recommended.range && (
                <p className="text-sm text-muted-foreground">
                  Simulated range {formatIndexRange({ low: assistant.recommended.range.low / 100, high: assistant.recommended.range.high / 100 })}
                </p>
              )}
              <p className="text-sm text-muted-foreground">
                {assistant.recommended.labelled ?? assistant.recommended.answers} labelled answers
              </p>
            </>
          ) : (
            <p className="text-sm">Recommended: not measured yet</p>
          )}
          {assistant.named && <p className="text-sm">Named: {namedFromSummary(assistant.named)} (secondary)</p>}
        </li>
      ))}
    </ul>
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
