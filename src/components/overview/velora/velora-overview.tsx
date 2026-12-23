import { CitationChanges } from "@/components/overview/citation-changes"
import { IntentOutcomes } from "@/components/overview/intent-outcomes"
import { VisibilityQuadrant } from "@/components/overview/visibility-quadrant"
import { CoverageAreaChart } from "@/components/overview/velora/coverage-area-chart"
import { MetricConstellation } from "@/components/overview/velora/metric-constellation"
import { SourceTreemap } from "@/components/overview/velora/source-treemap"
import { SurfaceRadialChart } from "@/components/overview/velora/surface-radial-chart"
import { VeloraCompetitiveCard } from "@/components/overview/velora/velora-competitive-card"
import { VeloraVisibilityHero } from "@/components/overview/velora/velora-visibility-hero"
import { Badge } from "@/components/ui/badge"
import type { VisibilityReport } from "@/features/reporting/types"

export function VeloraOverview({ report, filters }: { report: VisibilityReport; filters?: React.ReactNode }) {
  return (
    <div className="min-w-0 space-y-5">
      <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">AI visibility overview</h1>
            <Badge className="border-primary/20 bg-accent text-accent-foreground" variant="outline">Example study</Badge>
          </div>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            The same rapid report, re-composed as an interactive data story with a wider visualization vocabulary.
          </p>
        </div>
        {filters}
      </div>
      <VeloraVisibilityHero report={report} />
      <MetricConstellation report={report} />
      <div className="grid min-w-0 gap-5 xl:grid-cols-[1.55fr_0.8fr]">
        <CoverageAreaChart report={report} />
        <SurfaceRadialChart surfaces={report.surfaces} />
      </div>
      <VeloraCompetitiveCard report={report} />
      <div className="grid min-w-0 gap-5 xl:grid-cols-2">
        <div className="min-w-0"><VisibilityQuadrant competitors={report.competitors} /></div>
        <div className="min-w-0"><IntentOutcomes outcomes={report.outcomes} /></div>
      </div>
      <div className="grid min-w-0 gap-5 xl:grid-cols-[0.85fr_1.15fr]">
        <div className="min-w-0"><CitationChanges citations={report.citations} /></div>
        <SourceTreemap sources={report.sources} />
      </div>
    </div>
  )
}
