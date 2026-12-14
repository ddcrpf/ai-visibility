"use client"

import { PolarAngleAxis, RadialBar, RadialBarChart } from "recharts"

import { ChartConfig, ChartContainer } from "@/components/ui/chart"
import { NumberTicker } from "@/components/velora/number-ticker"

const chartConfig = {
  score: { label: "Visibility score", color: "var(--chart-1)" },
} satisfies ChartConfig

export function ScoreGauge({ score }: { score: number | null }) {
  return (
    <div aria-label={score === null ? "Overall visibility score: not available" : `Overall visibility score: ${score} out of 100`} className="relative mx-auto size-52" role="img">
      <ChartContainer className="size-full" config={chartConfig}>
        <RadialBarChart data={[{ score: score ?? 0 }]} endAngle={-40} innerRadius={74} outerRadius={98} startAngle={220}>
          <PolarAngleAxis angleAxisId={0} domain={[0, 100]} tick={false} type="number" />
          <RadialBar
            background={{ fill: "rgba(79,70,229,0.10)" }}
            cornerRadius={18}
            dataKey="score"
            fill="var(--color-score)"
            isAnimationActive="auto"
          />
        </RadialBarChart>
      </ChartContainer>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-content-center text-center">
        {score === null ? (
          <span className="text-6xl font-semibold tracking-[-0.07em]">—</span>
        ) : (
          <NumberTicker className="text-6xl font-semibold tracking-[-0.07em]" value={score} />
        )}
        <span className="mt-1 text-xs font-medium text-muted-foreground">out of 100</span>
      </div>
    </div>
  )
}

