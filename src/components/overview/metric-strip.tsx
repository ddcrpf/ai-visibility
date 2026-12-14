import type { ReactNode } from "react"
import { Crosshair } from "lucide-react"

import { Card, CardContent } from "@/components/ui/card"
import type { VisibilityReport } from "@/features/reporting/types"

export function MetricStrip({ report }: { report: VisibilityReport }) {
  const mentionLeader = Math.max(0, ...report.competitors.map((competitor) => competitor.mentions ?? 0))
  const mentions = report.metrics.mentions
  const mentionRatio = mentions !== null && mentionLeader > 0 ? (mentions / mentionLeader) * 100 : 0
  const measuredVoice = report.competitors.flatMap((competitor) =>
    competitor.shareOfVoice === null ? [] : [{ name: competitor.brand, value: competitor.shareOfVoice }],
  )
  const reportedVoice = measuredVoice.reduce((sum, segment) => sum + segment.value, 0)
  const voiceSegments = [
    ...measuredVoice,
    { name: "Rest of market", value: Number((100 - reportedVoice).toFixed(1)) },
  ].filter((segment) => segment.value > 0)
  const voiceSummary = `Share of voice composition: ${voiceSegments.map((segment) => `${segment.name} ${segment.value} percent`).join(", ")}`

  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <MetricCard change={formatChange(mentions, report.metrics.mentionChange, "")} label="Brand mentions" value={mentions === null ? "—" : String(mentions)}>
        <div aria-label={mentions === null ? "Brand mentions: not yet measured" : `Brand mentions relative to market leader: ${mentions} of ${mentionLeader}`} className="w-24" role="img">
          <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-chart-2" style={{ width: `${mentionRatio}%` }} /></div>
          <p className="mt-1.5 text-right text-[10px] text-muted-foreground">{Math.round(mentionRatio)}% of leader</p>
        </div>
      </MetricCard>
      <MetricCard change={formatChange(report.metrics.averagePosition, report.metrics.positionChange, " places", true)} label="Average position" value={report.metrics.averagePosition === null ? "—" : report.metrics.averagePosition.toFixed(1)}>
        <span className="grid size-10 place-items-center rounded-xl bg-accent text-accent-foreground"><Crosshair className="size-5" aria-hidden="true" /></span>
      </MetricCard>
      <MetricCard change={formatChange(report.metrics.shareOfVoice, report.metrics.shareOfVoiceChange, " pts")} label="Share of voice" value={report.metrics.shareOfVoice === null ? "—" : `${report.metrics.shareOfVoice.toFixed(1)}%`}>
        <div aria-label={voiceSummary} className="w-24" role="img">
          <div className="flex h-2 overflow-hidden rounded-full bg-muted">
            {voiceSegments.map((segment, index) => <span className="h-full" key={segment.name} style={{ backgroundColor: voiceColors[index], width: `${segment.value}%` }} />)}
          </div>
          <p className="mt-1.5 text-right text-[10px] text-muted-foreground">market composition</p>
        </div>
      </MetricCard>
    </div>
  )
}

const voiceColors = ["#5b4ff2", "#12b8a6", "#f59e0b", "#e83e8c", "#98a2b3"]

function MetricCard({ label, value, change, children }: { label: string; value: string; change: string; children: ReactNode }) {
  return (
    <Card size="sm">
      <CardContent className="flex items-center justify-between gap-4">
        <div><p className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p><p className="mt-1 text-xs text-emerald-700">{change}</p></div>
        {children}
      </CardContent>
    </Card>
  )
}

/** A measured metric with no change has no earlier comparable report; an unmeasured metric has neither. */
function formatChange(metric: number | null, value: number | null, suffix: string, invert = false) {
  if (metric === null) return "Not yet measured"
  if (value === null) return "No earlier report"
  const favorable = invert ? value < 0 : value > 0
  return `${favorable ? "Improved" : "Changed"} ${Math.abs(value)}${suffix}`
}
