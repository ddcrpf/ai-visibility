"use client"

import { ArrowDownRight, ArrowUpRight } from "lucide-react"

import { BrandLogo } from "@/components/brand/brand-logo"
import { EvidenceSheet } from "@/components/report/evidence-sheet"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { CitationCategory, CitationSummary } from "@/features/reporting/types"
import { getDomainLogo } from "@/lib/brand-assets"

const tabs: Array<{ value: CitationCategory; label: string }> = [
  { value: "top", label: "Top sources" },
  { value: "new", label: "New this run" },
  { value: "gaining", label: "Gaining" },
]

export function CitationChanges({ citations }: { citations: CitationSummary[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Citation movement</CardTitle>
        <CardDescription>Sources shaping how AI systems describe your market.</CardDescription>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="top">
          <TabsList aria-label="Citation views">
            {tabs.map((tab) => <TabsTrigger key={tab.value} value={tab.value}>{tab.label}</TabsTrigger>)}
          </TabsList>
          {tabs.map((tab) => (
            <TabsContent className="divide-y" key={tab.value} value={tab.value}>
              {citations.filter((citation) => citation.category === tab.value).map((citation) => (
                <div className="grid gap-3 py-4 first:pt-2 last:pb-0 sm:grid-cols-[1fr_auto] sm:items-center" key={citation.id}>
                  <div className="flex items-start gap-3">
                    <BrandLogo name={citation.domain} src={getDomainLogo(citation.domain)} />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium">{citation.title}</p>
                        <Badge variant="secondary">{citation.count} citations</Badge>
                        {citation.change === null ? (
                          <span className="text-xs text-muted-foreground">—</span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-emerald-700">
                            {citation.change >= 0 ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}
                            {Math.abs(citation.change)}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">{citation.domain}</p>
                    </div>
                  </div>
                  <EvidenceSheet
                    evidenceCount={citation.evidenceCount}
                    interpretation={citation.summary}
                    pages={[{ title: citation.title, domain: citation.domain, url: citation.url }]}
                    runDate={citation.runDate}
                    summary={citation.summary}
                    surfaces={citation.surfaces}
                    title={citation.title}
                  />
                </div>
              ))}
            </TabsContent>
          ))}
        </Tabs>
      </CardContent>
    </Card>
  )
}
