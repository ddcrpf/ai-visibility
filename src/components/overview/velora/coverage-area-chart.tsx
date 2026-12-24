"use client"

import { Area, AreaChart, CartesianGrid, Line, XAxis, YAxis } from "recharts"

import { ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import type { VisibilityReport } from "@/features/reporting/types"

const chartConfig = {
  current: { label: "Your brand", color: "var(--chart-1)" },
  leader: { label: "Market leader", color: "var(--chart-2)" },
  challenger: { label: "Closest challenger", color: "var(--chart-3)" },
} satisfies ChartConfig

export function CoverageAreaChart({ report }: { report: VisibilityReport }) {
  const current = report.competitors.find((competitor) => competitor.isCurrentBrand)?.brand ?? report.brandName
  const others = report.competitors.filter((competitor) => !competitor.isCurrentBrand)
  const leader = [...others].sort((a, b) => (b.coverage ?? -1) - (a.coverage ?? -1))[0]?.brand
  const challenger = [...others].sort((a, b) => Math.abs((a.coverage ?? 0) - (report.namedScore ?? 0)) - Math.abs((b.coverage ?? 0) - (report.namedScore ?? 0)))[0]?.brand
  const data = report.trend.map((point) => ({
    date: point.date,
    current: point.series[current],
    leader: leader ? point.series[leader] : undefined,
    challenger: challenger ? point.series[challenger] : undefined,
  }))
  const latest = data.at(-1)
  const summary = `Coverage trend ending ${latest?.date}: ${current} ${latest?.current}, ${leader} ${latest?.leader}, ${challenger} ${latest?.challenger}`

  return (
    <section className="min-w-0 rounded-2xl border bg-card p-5 shadow-[0_14px_40px_-32px_rgba(79,70,229,0.5)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Coverage momentum</h2>
          <p className="mt-1 text-sm text-muted-foreground">Your trajectory against the leader and closest challenger.</p>
        </div>
        <p className="rounded-full bg-accent px-3 py-1 text-xs font-medium text-accent-foreground">0–100 coverage</p>
      </div>
      {report.trend.length === 0 ? (
        <p className="mt-4 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">Not yet measured: a trend needs at least two comparable reports.</p>
      ) : (
      <>
      <div aria-label={summary} className="mt-4" role="img">
        <ChartContainer className="max-h-[320px] min-h-[260px] w-full" config={chartConfig}>
          <AreaChart accessibilityLayer data={data} margin={{ left: 2, right: 8, top: 12 }}>
            <defs>
              <linearGradient id="example-current-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="var(--color-current)" stopOpacity={0.3} />
                <stop offset="100%" stopColor="var(--color-current)" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 6" vertical={false} />
            <XAxis axisLine={false} dataKey="date" tickLine={false} tickMargin={10} />
            <YAxis axisLine={false} domain={[40, 90]} tickLine={false} width={28} />
            <ChartTooltip content={<ChartTooltipContent />} />
            <Area
              dataKey="current"
              fill="url(#example-current-fill)"
              isAnimationActive="auto"
              stroke="var(--color-current)"
              strokeWidth={3}
              type="monotone"
            />
            <Line dataKey="leader" dot={false} isAnimationActive="auto" stroke="var(--color-leader)" strokeDasharray="5 5" strokeWidth={2} type="monotone" />
            <Line dataKey="challenger" dot={false} isAnimationActive="auto" stroke="var(--color-challenger)" strokeWidth={2} type="monotone" />
          </AreaChart>
        </ChartContainer>
      </div>
      <div className="mt-2 flex flex-wrap gap-4 text-xs text-muted-foreground">
        <LegendDot color="var(--chart-1)" label={current} />
        <LegendDot color="var(--chart-2)" label={leader ?? "Market leader"} dashed />
        <LegendDot color="var(--chart-3)" label={challenger ?? "Closest challenger"} />
      </div>
      </>
      )}
    </section>
  )
}

function LegendDot({ color, label, dashed = false }: { color: string; label: string; dashed?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className={dashed ? "h-0 w-5 border-t-2 border-dashed" : "h-0.5 w-5"} style={{ backgroundColor: dashed ? undefined : color, borderColor: color }} />
      {label}
    </span>
  )
}
