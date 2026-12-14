"use client"

import { BrandLogo } from "@/components/brand/brand-logo"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { CitationSummary } from "@/features/reporting/types"
import { getDomainLogo } from "@/lib/brand-assets"

type SourceRankingsProps = {
  citations: CitationSummary[]
  competitorOverlap?: Array<{ domain: string; competitors: number; citations: number }>
}

export function SourceRankings({ citations, competitorOverlap = [] }: SourceRankingsProps) {
  const domains = aggregateDomains(citations)

  return (
    <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
      <Card>
        <CardHeader>
          <CardTitle>Source rankings</CardTitle>
          <CardDescription>Domains and pages most often used in answers about your market.</CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="domains">
            <TabsList aria-label="Source ranking view">
              <TabsTrigger value="domains">Domains</TabsTrigger>
              <TabsTrigger value="pages">Pages</TabsTrigger>
            </TabsList>
            <TabsContent className="pt-3" value="domains">
              <Table>
                <TableHeader><TableRow><TableHead>Domain</TableHead><TableHead>Citations</TableHead><TableHead>AI surfaces</TableHead></TableRow></TableHeader>
                <TableBody>
                  {domains.map((domain) => (
                    <TableRow key={domain.name}><TableCell className="font-medium"><span className="inline-flex items-center gap-2"><BrandLogo name={domain.name} src={getDomainLogo(domain.name)} />{domain.name}</span></TableCell><TableCell>{domain.count}</TableCell><TableCell>{domain.surfaceCount}</TableCell></TableRow>
                  ))}
                </TableBody>
              </Table>
            </TabsContent>
            <TabsContent className="pt-3" value="pages">
              <Table>
                <TableHeader><TableRow><TableHead>Page</TableHead><TableHead>Domain</TableHead><TableHead>Citations</TableHead></TableRow></TableHeader>
                <TableBody>
                  {[...citations].sort((a, b) => b.count - a.count).map((citation) => (
                    <TableRow key={citation.id}><TableCell className="font-medium"><span className="inline-flex items-center gap-2"><BrandLogo name={citation.domain} src={getDomainLogo(citation.domain)} />{citation.title}</span></TableCell><TableCell>{citation.domain}</TableCell><TableCell>{citation.count}</TableCell></TableRow>
                  ))}
                </TableBody>
              </Table>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Competitor source overlap</CardTitle>
          <CardDescription>Sources that also support answers mentioning tracked competitors.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {competitorOverlap.length === 0 ? (
            <p className="text-sm text-muted-foreground">No shared competitor sources were detected in this run.</p>
          ) : competitorOverlap.map((source) => (
            <div className="flex items-center justify-between gap-3 border-b pb-3 last:border-0 last:pb-0" key={source.domain}>
              <div className="flex items-center gap-3"><BrandLogo name={source.domain} src={getDomainLogo(source.domain)} /><div><p className="font-medium">{source.domain}</p><p className="text-xs text-muted-foreground">{source.citations} citations in this report</p></div></div>
              <Badge variant="secondary">{source.competitors} competitors</Badge>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}

function aggregateDomains(citations: CitationSummary[]) {
  const domains = new Map<string, { count: number; surfaces: Set<string> }>()

  for (const citation of citations) {
    const current = domains.get(citation.domain) ?? { count: 0, surfaces: new Set<string>() }
    current.count += citation.count
    citation.surfaces.forEach((surface) => current.surfaces.add(surface))
    domains.set(citation.domain, current)
  }

  return [...domains.entries()]
    .map(([name, value]) => ({ name, count: value.count, surfaceCount: value.surfaces.size }))
    .sort((a, b) => b.count - a.count)
}
