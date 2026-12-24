import { ArrowRight, Sparkles, TrendingDown, TrendingUp } from "lucide-react"
import Link from "next/link"

import { ReportScope } from "@/components/report/report-scope"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  JUDGE_UNCHECKED,
  NEED_WEIGHT_NOTE,
  NO_CLEAR_ANSWERS,
  RANGE_EXPLANATION,
  SCORE_UNAVAILABLE,
  SMALL_COUNT,
  coverageSentence,
  namedIn,
  recommendedIn,
} from "@/features/reporting/headline-copy"
import type { AssistantHeadline, NamedSummary, RecommendedSummary, VisibilityReport } from "@/features/reporting/types"

export function VisibilitySummary({ report }: { report: VisibilityReport }) {
  const published = report.assistants.filter((assistant) => assistant.status === "published")
  const single = published.length === 1 ? published[0] : null
  const recommended = single?.recommended ?? null
  const showScore = Boolean(recommended && recommended.score !== null && recommended.denominator >= SMALL_COUNT)
  const unclear = published.reduce((sum, assistant) => sum + (assistant.recommended?.undecided ?? 0), 0)
  const unlabelled = report.labelledAnswers ? Math.max(0, report.labelledAnswers.total - report.labelledAnswers.labelled) : 0
  const coverage = coverageSentence(unlabelled, unclear)
  const showRangeHelp = published.some((assistant) => assistant.recommended && assistant.recommended.score !== null && assistant.recommended.denominator >= SMALL_COUNT)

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
              {single?.named && <p className="mt-2 text-sm text-muted-foreground">{namedIn(single.named.numerator, single.named.denominator, single.named.index != null)}</p>}
            </div>
          ) : published.length > 1 ? (
            <AssistantScores assistants={published} />
          ) : recommended ? (
            <RecommendedBlock recommended={recommended} named={single?.named ?? null} showScore={showScore} />
          ) : (
            <p className="text-2xl font-semibold">Recommended: not measured yet</p>
          )}
          {report.score !== null && report.scoreChange !== null && report.recommendedMeasured && <ScoreChange value={report.scoreChange} />}
        </div>
        <div className="space-y-4">
          <div>
            <p className="text-lg font-medium leading-snug">{report.takeaway}</p>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">{report.explanation}</p>
            {report.judgeHelp && <p className="mt-2 max-w-3xl text-sm leading-6">{report.judgeHelp}</p>}
            {report.recommendedMeasured && (
              <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">{JUDGE_UNCHECKED}</p>
            )}
            {coverage && <p className="mt-2 text-sm">{coverage}</p>}
            {showRangeHelp && (
              <details className="mt-2 text-sm text-muted-foreground">
                <summary className="cursor-pointer font-medium text-foreground">How this is worked out</summary>
                <p className="mt-2 leading-6">{RANGE_EXPLANATION} {NEED_WEIGHT_NOTE}</p>
              </details>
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

function RecommendedBlock({ recommended, named, showScore }: { recommended: RecommendedSummary; named: NamedSummary | null; showScore: boolean }) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">Recommended</p>
      {recommended.denominator === 0 ? (
        <p className="text-xl font-semibold tracking-tight">{NO_CLEAR_ANSWERS}</p>
      ) : recommended.score === null ? (
        <p className="text-xl font-semibold tracking-tight">{SCORE_UNAVAILABLE}</p>
      ) : showScore ? (
        <div className="flex items-end gap-3">
          <span className="text-7xl font-semibold tracking-[-0.07em] tabular-nums">{recommended.score}</span>
          <span className="mb-2 text-lg text-muted-foreground">/ 100</span>
        </div>
      ) : null}
      {recommended.denominator > 0 && (
        <p className="mt-2 text-lg font-medium">{recommendedIn(recommended.numerator, recommended.denominator)}</p>
      )}
      {showScore && recommended.range && (
        <p className="mt-2 text-sm text-muted-foreground">Simulated range {recommended.range.low} to {recommended.range.high}</p>
      )}
      {showScore && <p className="mt-1 text-sm text-muted-foreground">{NEED_WEIGHT_NOTE}</p>}
      {named && <p className="mt-2 text-sm">{namedIn(named.numerator, named.denominator, named.index != null)}</p>}
    </div>
  )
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
              {assistant.recommended.denominator === 0 ? (
                <p className="text-sm font-medium">{NO_CLEAR_ANSWERS}</p>
              ) : assistant.recommended.score === null ? (
                <p className="text-sm font-medium">{SCORE_UNAVAILABLE}</p>
              ) : assistant.recommended.denominator >= SMALL_COUNT ? (
                <p className="text-2xl font-semibold tabular-nums">Recommended score {assistant.recommended.score}</p>
              ) : null}
              {assistant.recommended.denominator > 0 && (
                <p className="text-sm font-medium">{recommendedIn(assistant.recommended.numerator, assistant.recommended.denominator)}</p>
              )}
              {assistant.recommended.score !== null && assistant.recommended.denominator >= SMALL_COUNT && assistant.recommended.range && (
                <p className="text-sm text-muted-foreground">
                  Simulated range {assistant.recommended.range.low} to {assistant.recommended.range.high}
                </p>
              )}
            </>
          ) : (
            <p className="text-sm">Recommended: not measured yet</p>
          )}
          {assistant.named && <p className="text-sm">{namedIn(assistant.named.numerator, assistant.named.denominator, assistant.named.index != null)}</p>}
        </li>
      ))}
    </ul>
  )
}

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
