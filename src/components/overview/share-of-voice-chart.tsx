"use client"

import { Cell, Pie, PieChart } from "recharts"

import { BrandLogo } from "@/components/brand/brand-logo"
import { ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import type { CompetitorSummary } from "@/features/reporting/types"
import { getBrandLogo } from "@/lib/brand-assets"

const colors = ["#5b4ff2", "#12b8a6", "#f59e0b", "#e83e8c", "#98a2b3"]
const config = { share: { label: "Share of voice" } } satisfies ChartConfig

export function ShareOfVoiceChart({ competitors, brandName }: { competitors: CompetitorSummary[]; brandName: string }) {
  const measured = competitors.flatMap((competitor) =>
    competitor.shareOfVoice === null
      ? []
      : [{ name: competitor.brand, value: competitor.shareOfVoice, current: competitor.isCurrentBrand }],
  )
  const reportedShare = measured.reduce((sum, item) => sum + item.value, 0)
  const data = [
    ...measured,
    ...(reportedShare < 100 ? [{ name: "Rest of market", value: Number((100 - reportedShare).toFixed(1)), current: false }] : []),
  ]
  const current = measured.find((item) => item.current)
  const summary = `Share of voice comparison: ${data.map((item) => `${item.name} ${item.value} percent`).join(", ")}`

  if (measured.length === 0) return <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">Share of voice by brand is not measured yet.</p>

  return (
    <div className="grid gap-5 sm:grid-cols-[220px_1fr] sm:items-center">
      <div aria-label={summary} className="relative mx-auto w-full max-w-56" role="img">
        <ChartContainer className="aspect-square" config={config}>
          <PieChart>
            <ChartTooltip content={<ChartTooltipContent hideLabel />} />
            <Pie data={data} dataKey="value" innerRadius={60} isAnimationActive={false} nameKey="name" outerRadius={88} strokeWidth={3}>
              {data.map((item, index) => <Cell fill={colors[index]} key={item.name} />)}
            </Pie>
          </PieChart>
        </ChartContainer>
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-content-center text-center">
          <span className="text-2xl font-semibold tabular-nums">{current?.value.toFixed(1)}%</span>
          <span className="text-[11px] text-muted-foreground">your share</span>
        </div>
      </div>
      <div className="space-y-3">
        {data.map((item, index) => (
          <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2" key={item.name}>
            {item.name === "Rest of market" ? (
              <span aria-hidden="true" className="size-7 rounded-lg border bg-muted" />
            ) : (
              <BrandLogo name={item.name} src={getBrandLogo(item.name)} />
            )}
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-medium">{item.name === brandName ? "Your brand" : item.name}</span>
                <span className="text-sm font-semibold tabular-nums">{item.value}%</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full" style={{ backgroundColor: colors[index], width: `${item.value}%` }} />
              </div>
            </div>
            <span aria-hidden="true" className="size-2 rounded-full" style={{ backgroundColor: colors[index] }} />
          </div>
        ))}
      </div>
    </div>
  )
}
