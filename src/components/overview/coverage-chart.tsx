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

const chartConfig = {
  sampleBrand: { label: "Sample Brand", color: "var(--chart-1)" },
  competitorA: { label: "Competitor A", color: "var(--chart-2)" },
  competitorB: { label: "Competitor B", color: "var(--chart-3)" },
  competitorC: { label: "Competitor C", color: "var(--chart-4)" },
} satisfies ChartConfig

export function CoverageChart({ report }: { report: VisibilityReport }) {
  const data = report.trend.map((point) => ({
    date: point.date,
    sampleBrand: point.series["Sample Brand"],
    competitorA: point.series["Competitor A"],
    competitorB: point.series["Competitor B"],
    competitorC: point.series["Competitor C"],
  }))
  const latest = report.trend.at(-1)?.series ?? {}
  const summary = Object.entries(latest)
    .map(([brand, value]) => `${brand} ${value} percent`)
    .join(", ")

  return (
    <Card>
      <CardHeader>
        <CardTitle>Coverage trend</CardTitle>
        <CardDescription>How often each brand is represented across monitored discovery questions.</CardDescription>
      </CardHeader>
      <CardContent>
        {report.trend.length === 0 ? (
          <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">Not yet measured: a trend needs at least two comparable reports.</p>
        ) : (
        <>
        <p className="mb-3 text-xs text-muted-foreground">Coverage scale: 0 to 100</p>
        <div aria-label={summary} role="img">
          <ChartContainer className="max-h-[300px] min-h-[240px] w-full" config={chartConfig}>
            <LineChart accessibilityLayer data={data} margin={{ left: 4, right: 12, top: 8 }}>
              <CartesianGrid strokeDasharray="4 4" vertical={false} />
              <XAxis axisLine={false} dataKey="date" tickLine={false} tickMargin={8} />
              <YAxis axisLine={false} domain={[0, 100]} tickLine={false} width={28} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Legend content={<ChartLegendContent className="flex-wrap" />} />
              <Line dataKey="sampleBrand" dot={{ r: 3 }} isAnimationActive={false} stroke="var(--color-sampleBrand)" strokeWidth={3} type="monotone" />
              <Line dataKey="competitorA" dot={false} isAnimationActive={false} stroke="var(--color-competitorA)" strokeWidth={2} type="monotone" />
              <Line dataKey="competitorB" dot={false} isAnimationActive={false} stroke="var(--color-competitorB)" strokeWidth={2} type="monotone" />
              <Line dataKey="competitorC" dot={false} isAnimationActive={false} stroke="var(--color-competitorC)" strokeWidth={2} type="monotone" />
            </LineChart>
          </ChartContainer>
        </div>
        </>
        )}
      </CardContent>
    </Card>
  )
}
