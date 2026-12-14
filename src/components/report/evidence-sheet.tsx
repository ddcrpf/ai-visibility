"use client"

import { CalendarDays, ExternalLink, Layers3 } from "lucide-react"
import Link from "next/link"

import { BrandLogo } from "@/components/brand/brand-logo"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import type { SupportingPage } from "@/features/reporting/types"
import { getBrandLogo, getDomainLogo } from "@/lib/brand-assets"

type EvidenceSheetProps = {
  title: string
  summary: string
  interpretation: string
  evidenceCount: number
  surfaces: string[]
  runDate: string
  pages: SupportingPage[]
  triggerLabel?: string
}

export function EvidenceSheet({
  title,
  summary,
  interpretation,
  evidenceCount,
  surfaces,
  runDate,
  pages,
  triggerLabel = `View evidence for ${title}`,
}: EvidenceSheetProps) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button size="sm" variant="outline">{triggerLabel}</Button>
      </SheetTrigger>
      <SheetContent aria-label={title} className="w-full sm:max-w-lg">
        <SheetHeader className="border-b">
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>{summary}</SheetDescription>
        </SheetHeader>
        <ScrollArea className="min-h-0 flex-1 px-4">
          <div className="space-y-5 pb-8">
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">What this means</p>
              <p className="mt-2 leading-6">{interpretation}</p>
            </div>
            <Separator />
            <div className="grid grid-cols-2 gap-3">
              <EvidenceFact icon={Layers3} label="Supporting evidence" value={`${evidenceCount} observations`} />
              <EvidenceFact icon={CalendarDays} label="Run date" value={formatDate(runDate)} />
            </div>
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">Observed on</p>
              <div className="flex flex-wrap gap-2">
                {surfaces.map((surface) => (
                  <Badge className="gap-1.5" key={surface} variant="outline">
                    <BrandLogo name={surface} size="xs" src={getBrandLogo(surface)} />
                    {surface}
                  </Badge>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">{formatList(surfaces)}</p>
            </div>
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">Supporting sources</p>
              <div className="space-y-2">
                {pages.map((page) => (
                  <Link className="flex items-start justify-between gap-3 rounded-lg border p-3 hover:bg-muted" href={page.url} key={page.url} target="_blank">
                    <span className="flex items-start gap-3"><BrandLogo name={page.domain} src={getDomainLogo(page.domain)} /><span><span className="block font-medium">{page.title}</span><span className="text-xs text-muted-foreground">{page.domain}</span></span></span>
                    <ExternalLink className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </Link>
                ))}
              </div>
            </div>
            <Badge variant="secondary">Summarized evidence</Badge>
          </div>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  )
}

function EvidenceFact({ icon: Icon, label, value }: { icon: typeof Layers3; label: string; value: string }) {
  return <div className="rounded-lg bg-muted p-3"><Icon className="mb-2 size-4 text-primary" aria-hidden="true" /><span className="block text-xs text-muted-foreground">{label}</span><span className="mt-1 block font-medium">{value}</span></div>
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value))
}

function formatList(values: string[]) {
  return new Intl.ListFormat("en", { style: "long", type: "conjunction" }).format(values)
}
