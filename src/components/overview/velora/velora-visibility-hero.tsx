import { ArrowRight, Sparkles, TrendingUp } from "lucide-react"
import Link from "next/link"

import { ScoreGauge } from "@/components/overview/velora/score-gauge"
import { ReportScope } from "@/components/report/report-scope"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card3D, Card3DItem } from "@/components/velora/3d-card"
import { WavyBackground } from "@/components/velora/wavy-background"
import { NO_CLEAR_ANSWERS, SMALL_COUNT, recommendedIn } from "@/features/reporting/headline-copy"
import type { RecommendedSummary, VisibilityReport } from "@/features/reporting/types"

export function VeloraVisibilityHero({ report }: { report: VisibilityReport }) {
  return (
    <section className="relative isolate overflow-hidden rounded-3xl border bg-white shadow-[0_24px_80px_-52px_rgba(79,70,229,0.65)]">
      <WavyBackground
        blur={28}
        className="opacity-70 [mask-image:linear-gradient(to_bottom,black,transparent_88%)]"
        colors={["#ddd9ff", "#bceee8", "#fee2ad", "#fac8df"]}
        opacity={0.42}
        speed="slow"
        waves={6}
      />
      <div className="absolute inset-0 -z-10 bg-[linear-gradient(100deg,rgba(255,255,255,.9)_12%,rgba(255,255,255,.55)_56%,rgba(255,255,255,.88)_100%)]" />
      <div className="relative grid gap-8 p-6 lg:grid-cols-[1fr_330px] lg:items-center lg:p-8">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-primary">
              <Sparkles className="size-4" aria-hidden="true" />
              API-backed estimate
            </span>
            <Badge className="bg-white/75 backdrop-blur" variant="outline">
              {report.kind === "rapid" ? "Rapid report" : "Tracked report"}
            </Badge>
          </div>
          <h2 className="mt-4 max-w-3xl text-balance text-2xl font-semibold leading-tight tracking-tight md:text-3xl">
            {report.takeaway}
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">{report.explanation}</p>
          <div className="mt-5">
            <ReportScope
              generatedAt={report.generatedAt}
              kind={report.kind}
              questionCount={report.questionCount}
              scope={report.scope}
              surfaces={report.surfaces}
            />
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            {report.outcomes.length > 0 && (
              <Button asChild>
                <Link href="/diagnosis?category=enterprise-trust">
                  Review trust gap
                  <ArrowRight data-icon="inline-end" />
                </Link>
              </Button>
            )}
            {report.score !== null && report.scoreChange !== null && (
              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700">
                <TrendingUp className="size-4" aria-hidden="true" />
                {report.scoreChange} points since last run
              </span>
            )}
          </div>
        </div>
        <Card3D className="mx-auto w-full max-w-[330px]" maxTilt={5} perspective={1200}>
          <div className="rounded-[26px] border border-white/80 bg-white/78 p-5 shadow-[0_28px_60px_-38px_rgba(42,32,145,0.6)] backdrop-blur-xl">
            <Card3DItem depth={32}>
              <p className="text-center text-sm font-medium text-muted-foreground">{report.brandName}</p>
            </Card3DItem>
            <Card3DItem depth={58}>
              <ScoreGauge score={report.recommendedMeasured ? report.score : null} />
            </Card3DItem>
            <Card3DItem depth={26}>
              <HeroRecommended report={report} />
            </Card3DItem>
          </div>
        </Card3D>
      </div>
    </section>
  )
}

function HeroRecommended({ report }: { report: VisibilityReport }) {
  const published = report.assistants.filter((assistant) => assistant.status === "published")
  const recommended = published.length === 1 ? published[0].recommended : null
  return (
    <div className="text-center text-xs leading-5 text-muted-foreground">
      {!report.recommendedMeasured || !recommended ? (
        <p>Recommended: not measured yet.</p>
      ) : (
        <HeroRecommendedFigures recommended={recommended} />
      )}
    </div>
  )
}

function HeroRecommendedFigures({ recommended }: { recommended: RecommendedSummary }) {
  const showScore = recommended.score !== null && recommended.denominator >= SMALL_COUNT
  return (
    <>
      {recommended.denominator === 0 ? (
        <p>{NO_CLEAR_ANSWERS}</p>
      ) : recommended.score === null ? (
        <p>not available</p>
      ) : null}
      {recommended.denominator > 0 && <p>{recommendedIn(recommended.numerator, recommended.denominator)}</p>}
      {showScore && recommended.range && <p>Simulated range {recommended.range.low} to {recommended.range.high}</p>}
      <p>Need-weighted recommended score for one assistant. Several assistants are not blended.</p>
    </>
  )
}

