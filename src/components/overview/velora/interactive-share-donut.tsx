"use client"

import { Cell, Pie, PieChart, Sector, type PieSectorShapeProps } from "recharts"

import { BrandLogo } from "@/components/brand/brand-logo"
import { ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import type { CompetitorSummary } from "@/features/reporting/types"
import { getBrandLogo } from "@/lib/brand-assets"

const colors = ["#635bff", "#13b8a6", "#f59e0b", "#ec4899", "#98a2b3"]
const textColors = ["#4338ca", "#0f766e", "#b45309", "#be185d", "#475467"]
const chartConfig = { share: { label: "Share of voice" } } satisfies ChartConfig

export function InteractiveShareDonut({ competitors, brandName }: { competitors: CompetitorSummary[]; brandName: string }) {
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
  const current = data.find((item) => item.current)
  const summary = `Share of voice comparison: ${data.map((item) => `${item.name} ${item.value} percent`).join(", ")}`

  if (measured.length === 0) return <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">Share of voice by brand is not measured yet.</p>

  return (
    <div className="grid gap-6 lg:grid-cols-[280px_1fr] lg:items-center">
      <div aria-label={summary} className="relative mx-auto w-full max-w-72" role="img">
        <ChartContainer className="aspect-square" config={chartConfig}>
          <PieChart accessibilityLayer>
            <ChartTooltip content={<ChartTooltipContent hideLabel />} />
            <Pie
              data={data}
              dataKey="value"
              innerRadius={72}
              isAnimationActive="auto"
              nameKey="name"
              outerRadius={108}
              shape={renderSector}
              stroke="#fff"
              strokeWidth={4}
            >
              {data.map((item, index) => <Cell fill={colors[index % colors.length]} key={item.name} />)}
            </Pie>
          </PieChart>
        </ChartContainer>
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-content-center text-center">
          <span className="text-3xl font-semibold tabular-nums">{current?.value.toFixed(1)}%</span>
          <span className="text-xs text-muted-foreground">your share</span>
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
        {data.map((item, index) => (
          <div className="flex items-center gap-3 rounded-xl border border-transparent px-3 py-2.5 transition-colors hover:border-border hover:bg-muted/45" key={item.name}>
            {item.name === "Rest of market" ? (
              <span aria-hidden="true" className="size-8 rounded-lg border bg-muted" />
            ) : (
              <BrandLogo name={item.name} src={getBrandLogo(item.name)} />
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{item.name === brandName ? "Your brand" : item.name}</p>
              <p className="text-xs text-muted-foreground">{item.current ? "Current position" : "Market comparison"}</p>
            </div>
            <span className="text-sm font-semibold tabular-nums" style={{ color: textColors[index % textColors.length] }}>{item.value}%</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function renderSector(props: PieSectorShapeProps) {
  const outerRadius = Number(props.outerRadius ?? 0) + (props.isActive ? 8 : 0)
  return <Sector {...props} outerRadius={outerRadius} />
}
