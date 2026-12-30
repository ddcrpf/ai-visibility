"use client"

import { RadialBar, RadialBarChart } from "recharts"

import { BrandLogo } from "@/components/brand/brand-logo"
import { ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import { SMALL_COUNT } from "@/features/reporting/headline-copy"
import type { SurfaceSummary } from "@/features/reporting/types"
import { surfaceLogos } from "@/lib/brand-assets"

const colors = ["#635bff", "#13b8a6", "#f59e0b"]
const chartConfig = { score: { label: "Visibility" } } satisfies ChartConfig

function surfaceFigure(surface: SurfaceSummary): string {
  const recommended = surface.recommended
  if (!recommended || recommended.score === null) return "not available"
  if (recommended.denominator < SMALL_COUNT) return `${recommended.numerator} of ${recommended.denominator}`
  return String(recommended.score)
}

export function SurfaceRadialChart({ surfaces }: { surfaces: SurfaceSummary[] }) {
  const measured = surfaces.filter((surface) => surface.availability === "available" && surface.recommended)
  const available = measured
    .filter((surface) => surface.recommended!.score !== null && surface.recommended!.denominator >= SMALL_COUNT)
    .map((surface, index) => ({ ...surface, score: surface.recommended!.score, fill: colors[index % colors.length] }))
  const unavailable = surfaces.filter((surface) => surface.availability === "unavailable" || !surface.recommended)
  const summary = `AI surface comparison: ${measured.map((surface) => `${surface.label} recommended ${surfaceFigure(surface)}`).join(", ")}`

  return (
    <section className="min-w-0 rounded-2xl border bg-card p-5 shadow-[0_14px_40px_-32px_rgba(79,70,229,0.5)]">
      <div>
        <h2 className="font-semibold">Recommended by assistant</h2>
        <p className="mt-1 text-sm text-muted-foreground">Each ring is the recommended score. Named is not charted here.</p>
      </div>
      <div aria-label={summary} className="relative mx-auto mt-4 max-w-72" role="img">
        <ChartContainer className="aspect-square" config={chartConfig}>
          <RadialBarChart data={available} endAngle={-270} innerRadius="22%" outerRadius="96%" startAngle={90}>
            <ChartTooltip content={<ChartTooltipContent hideLabel nameKey="label" />} />
            <RadialBar
              background={{ fill: "rgba(16,24,40,0.055)" }}
              cornerRadius={12}
              dataKey="score"
              isAnimationActive="auto"
            />
          </RadialBarChart>
        </ChartContainer>
        <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
          <span aria-hidden="true" className="text-2xl font-semibold">{available.length}</span>
          <span aria-hidden="true" className="text-[11px] text-muted-foreground">surfaces</span>
          <span className="sr-only">{available.length} available surfaces</span>
        </div>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-3 xl:grid-cols-1 2xl:grid-cols-3">
        {measured.map((surface) => (
          <div className="flex items-center gap-2 rounded-xl bg-muted/55 p-2.5" key={surface.id}>
            <BrandLogo name={surface.label} src={surfaceLogos[surface.id]} />
            <div className="min-w-0">
              <p className="truncate text-xs text-muted-foreground">{surface.label}</p>
              <p className="font-semibold tabular-nums">{surfaceFigure(surface)}</p>
            </div>
          </div>
        ))}
      </div>
      {unavailable.map((surface) => (
        <p className="mt-3 rounded-xl bg-muted px-3 py-2 text-sm text-muted-foreground" key={surface.id}>
          {surface.explanation ?? `${surface.label}: Recommended: not measured yet`}
        </p>
      ))}
    </section>
  )
}
