"use client"

import { Cell, Pie, PieChart } from "recharts"

import { BrandLogo } from "@/components/brand/brand-logo"
import { ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { SourceSummary } from "@/features/reporting/types"
import { getDomainLogo } from "@/lib/brand-assets"

const colors = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)", "#98a2b3"]
const sourceChartConfig = { citations: { label: "Citations", color: "var(--chart-1)" } } satisfies ChartConfig

export function SourceDistribution({ sources }: { sources: SourceSummary[] }) {
  if (sources.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Source distribution</CardTitle>
          <CardDescription>Citation evidence will appear after a completed report.</CardDescription>
        </CardHeader>
        <CardContent>
          <Empty className="border">
            <EmptyHeader>
              <EmptyTitle>No source evidence yet</EmptyTitle>
              <EmptyDescription>Run a new visibility report to discover which sources shape your AI visibility.</EmptyDescription>
            </EmptyHeader>
            <EmptyContent />
          </Empty>
        </CardContent>
      </Card>
    )
  }

  const total = sources.reduce((sum, source) => sum + source.count, 0)
  const largest = [...sources].sort((a, b) => b.count - a.count)[0]
  return (
    <Card>
      <CardHeader>
        <CardTitle>Source distribution</CardTitle>
        <CardDescription>
          {total} citations. {largest.label} is the largest source category at {largest.share}%.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5 lg:grid-cols-[240px_1fr] lg:items-center">
        <div>
          <ChartContainer className="mx-auto aspect-square max-h-56" config={sourceChartConfig}>
            <PieChart>
              <ChartTooltip content={<ChartTooltipContent hideLabel />} />
              <Pie data={sources} dataKey="count" innerRadius={58} isAnimationActive={false} nameKey="label" outerRadius={90} strokeWidth={3}>
                {sources.map((source, index) => <Cell fill={colors[index]} key={source.label} />)}
              </Pie>
            </PieChart>
          </ChartContainer>
          <div className="mt-3 flex flex-wrap justify-center gap-x-3 gap-y-2">
            {sources.map((source, index) => (
              <span className="inline-flex items-center gap-1.5 text-xs" key={source.label}>
                <span className="size-2 rounded-full" style={{ backgroundColor: colors[index] }} />{source.label}
              </span>
            ))}
          </div>
        </div>
        <Table>
          <TableHeader><TableRow><TableHead>Category</TableHead><TableHead>Leading domains</TableHead><TableHead>Share</TableHead></TableRow></TableHeader>
          <TableBody>
            {sources.map((source) => (
              <TableRow key={source.label}><TableCell className="font-medium">{source.label}</TableCell><TableCell><span className="inline-flex max-w-52 items-center gap-2"><BrandLogo name={source.domains[0]} src={getDomainLogo(source.domains[0])} /><span className="truncate">{source.domains.join(", ")}</span></span></TableCell><TableCell>{source.share}%</TableCell></TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )
}
