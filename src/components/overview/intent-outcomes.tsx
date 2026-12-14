import { ArrowUpRight } from "lucide-react"

import { EvidenceSheet } from "@/components/report/evidence-sheet"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import type { IntentOutcome, OutcomeStatus } from "@/features/reporting/types"
import { cn } from "@/lib/utils"

const statusStyles: Record<OutcomeStatus, string> = {
  strong: "bg-emerald-50 text-emerald-700",
  watch: "bg-amber-50 text-amber-700",
  weak: "bg-red-50 text-red-700",
}

export function IntentOutcomes({ outcomes }: { outcomes: IntentOutcome[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Discovery outcomes</CardTitle>
        <CardDescription>How buyers are likely to understand your brand across key needs.</CardDescription>
      </CardHeader>
      <CardContent className="divide-y">
        {outcomes.length === 0 && (
          <Empty className="border">
            <EmptyHeader>
              <EmptyTitle>Intent-level outcomes are not measured yet</EmptyTitle>
              <EmptyDescription>This report measures brand inclusion per AI target, not per buyer intent.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
        {outcomes.map((outcome) => (
          <div className="grid gap-3 py-4 first:pt-0 last:pb-0 sm:grid-cols-[1fr_auto] sm:items-center" key={outcome.id}>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-medium">{outcome.label}</p>
                <Badge className={cn("capitalize", statusStyles[outcome.status])} variant="secondary">{outcome.status}</Badge>
                <span className="text-sm font-medium tabular-nums">{outcome.coverage}% coverage</span>
              </div>
              <p className="mt-1 text-sm leading-5 text-muted-foreground">{outcome.summary}</p>
            </div>
            <EvidenceSheet
              evidenceCount={outcome.evidenceCount}
              interpretation={outcome.interpretation}
              pages={outcome.pages}
              runDate={outcome.runDate}
              summary={outcome.summary}
              surfaces={outcome.surfaces}
              title={outcome.label}
              triggerLabel={`View ${outcome.label}`}
            />
          </div>
        ))}
        <p className="sr-only"><ArrowUpRight />Open a row to inspect the supporting evidence.</p>
      </CardContent>
    </Card>
  )
}
