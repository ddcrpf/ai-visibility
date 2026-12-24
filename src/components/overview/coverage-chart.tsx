"use client"

import { CartesianGrid, Legend, Line, LineChart, XAxis, YAxis } from "recharts"

import {
  ChartConfig,
  ChartContainer,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { VisibilityReport } from "@/features/reporting/types"

const COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"]

export function CoverageChart({ report }: { report: VisibilityReport }) {
  const brands = [...new Set(report.trend.flatMap((point) => Object.keys(point.series)))]
  const data = report.trend.map((point) => ({ date: point.date, ...point.series }))
  const latest = report.trend.at(-1)?.series ?? {}
  const summary = Object.entries(latest)
    .map(([brand, value]) => `${brand} ${value} percent`)
    .join(", ")
  const chartConfig = Object.fromEntries(
    brands.map((brand, index) => [brand, { label: brand, color: COLORS[index % COLORS.length] }]),
  ) satisfies ChartConfig

  return (
    <Card>
      <CardHeader>
        <CardTitle>Named coverage trend</CardTitle>
        <CardDescription>How often each brand is named across monitored discovery questions. This chart is named, not recommended.</CardDescription>
      </CardHeader>
      <CardContent>
        {report.trend.length === 0 ? (
          <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">Not yet measured: a trend needs at least two comparable reports.</p>
        ) : (
        <>
        <p className="mb-3 text-xs text-muted-foreground">Named coverage scale: 0 to 100</p>
        <div aria-label={summary} role="img">
          <ChartContainer className="max-h-[300px] min-h-[240px] w-full" config={chartConfig}>
            <LineChart accessibilityLayer data={data} margin={{ left: 4, right: 12, top: 8 }}>
              <CartesianGrid strokeDasharray="4 4" vertical={false} />
              <XAxis axisLine={false} dataKey="date" tickLine={false} tickMargin={8} />
              <YAxis axisLine={false} domain={[0, 100]} tickLine={false} width={28} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Legend content={<ChartLegendContent className="flex-wrap" />} />
              {brands.map((brand, index) => (
                <Line
                  dataKey={brand}
                  dot={{ r: index === 0 ? 3 : 0 }}
                  isAnimationActive={false}
                  key={brand}
                  stroke={COLORS[index % COLORS.length]}
                  strokeWidth={index === 0 ? 3 : 2}
                  type="monotone"
                />
              ))}
            </LineChart>
          </ChartContainer>
        </div>
        </>
        )}
      </CardContent>
    </Card>
  )
}
