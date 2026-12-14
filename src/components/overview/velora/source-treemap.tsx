"use client"

import { Treemap, type TreemapNode } from "recharts"

import { BrandLogo } from "@/components/brand/brand-logo"
import { ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { SourceSummary } from "@/features/reporting/types"
import { getDomainLogo } from "@/lib/brand-assets"

const colors = ["#635bff", "#13b8a6", "#f59e0b", "#ec4899", "#3b82f6", "#98a2b3"]
const chartConfig = { count: { label: "Citations" } } satisfies ChartConfig

export function SourceTreemap({ sources }: { sources: SourceSummary[] }) {
  const data = sources.map((source, index) => ({ ...source, name: source.label, value: source.count, fill: colors[index % colors.length] }))
  const summary = `Source citation map: ${sources.map((source) => `${source.label} ${source.count} citations`).join(", ")}`

  return (
    <section className="min-w-0 rounded-2xl border bg-card p-5 shadow-[0_14px_40px_-32px_rgba(79,70,229,0.5)]">
      <div>
        <h2 className="font-semibold">Source landscape</h2>
        <p className="mt-1 text-sm text-muted-foreground">Area represents citation volume; color separates source categories.</p>
      </div>
      <div aria-label={summary} className="mt-4" role="img">
        <ChartContainer className="h-[280px] w-full" config={chartConfig}>
          <Treemap
            content={renderTreemapCell}
            data={data}
            dataKey="value"
            isAnimationActive="auto"
            nameKey="name"
            stroke="#fff"
          >
            <ChartTooltip content={<ChartTooltipContent hideLabel />} />
          </Treemap>
        </ChartContainer>
      </div>
      <div className="mt-5 overflow-hidden rounded-xl border">
        <Table>
          <TableHeader><TableRow><TableHead>Category</TableHead><TableHead>Leading source</TableHead><TableHead className="text-right">Share</TableHead></TableRow></TableHeader>
          <TableBody>
            {sources.map((source, index) => (
              <TableRow key={source.label}>
                <TableCell className="font-medium"><span className="inline-flex items-center gap-2"><span className="size-2 rounded-full" style={{ backgroundColor: colors[index % colors.length] }} />{source.label}</span></TableCell>
                <TableCell><span className="inline-flex items-center gap-2"><BrandLogo name={source.domains[0]} src={getDomainLogo(source.domains[0])} /><span className="max-w-44 truncate">{source.domains[0]}</span></span></TableCell>
                <TableCell className="text-right tabular-nums">{source.share}%</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  )
}

function renderTreemapCell(props: TreemapNode) {
  if (props.depth !== 1) return <g />
  const fill = typeof props.fill === "string" ? props.fill : "#98a2b3"
  const showLabel = props.width > 90 && props.height > 48
  const count = typeof props.count === "number" ? props.count : props.value

  return (
    <g>
      <rect fill={fill} height={Math.max(0, props.height - 4)} rx={12} width={Math.max(0, props.width - 4)} x={props.x + 2} y={props.y + 2} />
      {showLabel && (
        <>
          <text fill="white" fontSize={12} fontWeight={600} x={props.x + 14} y={props.y + 24}>{props.name}</text>
          <text fill="rgba(255,255,255,.82)" fontSize={11} x={props.x + 14} y={props.y + 42}>{count} citations</text>
        </>
      )}
    </g>
  )
}
