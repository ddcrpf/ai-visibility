import type { ReactNode } from "react"

import { NumberTicker } from "@/components/velora/number-ticker"
import type { VisibilityReport } from "@/features/reporting/types"

const dots = Array.from({ length: 12 }, (_, index) => index)

export function MetricConstellation({ report }: { report: VisibilityReport }) {
  const mentionLeader = Math.max(0, ...report.competitors.map((competitor) => competitor.mentions ?? 0))
  const mentions = report.metrics.mentions
  const mentionRatio = mentions !== null && mentionLeader > 0 ? mentions / mentionLeader : 0
  const position = report.metrics.averagePosition
  const voice = report.metrics.shareOfVoice
  const filledDots = Math.round(mentionRatio * dots.length)

  return (
    <div className="grid gap-3 md:grid-cols-3">
      <MetricCard
        change={formatChange(mentions, report.metrics.mentionChange, "")}
        label="Brand mentions"
        value={mentions === null ? "—" : <NumberTicker value={mentions} />}
        visual={
          <div
            aria-label={mentions === null ? "Brand mentions: not yet measured" : `Brand mentions relative to market leader: ${mentions} of ${mentionLeader}`}
            className="grid grid-cols-4 gap-1.5"
            role="img"
          >
            {dots.map((dot) => (
              <span className={dot < filledDots ? "size-2.5 rounded-full bg-chart-2" : "size-2.5 rounded-full bg-muted"} key={dot} />
            ))}
          </div>
        }
      />
      <MetricCard
        change={formatChange(position, report.metrics.positionChange, " places", true)}
        label="Average position"
        value={position === null ? "—" : <NumberTicker decimalPlaces={1} value={position} />}
        visual={
          <div
            aria-label={position === null ? "Average answer position: not yet measured" : `Average answer position: ${position}`}
            className="grid size-14 place-items-center rounded-full border-[7px] border-chart-3/25 border-t-chart-3 text-xs font-semibold text-foreground"
            role="img"
          >
            {position === null ? "—" : `#${Math.round(position)}`}
          </div>
        }
      />
      <MetricCard
        change={formatChange(voice, report.metrics.shareOfVoiceChange, " pts")}
        label="Share of voice"
        value={voice === null ? "—" : <NumberTicker decimalPlaces={1} suffix="%" value={voice} />}
        visual={
          <div
            aria-label={voice === null ? "Share of voice: not yet measured" : `Share of voice: ${voice} percent`}
            className="relative size-14 rounded-full"
            role="img"
            style={{ background: `conic-gradient(var(--chart-4) ${voice ?? 0}%, var(--muted) 0)` }}
          >
            <span className="absolute inset-[7px] rounded-full bg-card" />
          </div>
        }
      />
    </div>
  )
}

function MetricCard({ label, value, change, visual }: { label: string; value: ReactNode; change: string; visual: ReactNode }) {
  return (
    <article className="group flex min-h-32 items-center justify-between gap-5 rounded-2xl border bg-card px-5 py-4 shadow-[0_10px_30px_-24px_rgba(79,70,229,0.55)] transition-[border-color,box-shadow] duration-200 hover:border-primary/25 hover:shadow-[0_18px_40px_-25px_rgba(79,70,229,0.45)]">
      <div>
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{value}</p>
        <p className="mt-2 text-xs font-medium text-emerald-700">{change}</p>
      </div>
      {visual}
    </article>
  )
}

/** A measured metric with no change has no earlier comparable report; an unmeasured metric has neither. */
function formatChange(metric: number | null, value: number | null, suffix: string, invert = false) {
  if (metric === null) return "Not yet measured"
  if (value === null) return "No earlier report"
  const favorable = invert ? value < 0 : value > 0
  return `${favorable ? "Improved" : "Changed"} ${Math.abs(value)}${suffix}`
}

