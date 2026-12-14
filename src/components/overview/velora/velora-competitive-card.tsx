import { BrandLogo } from "@/components/brand/brand-logo"
import { InteractiveShareDonut } from "@/components/overview/velora/interactive-share-donut"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { competitiveSummary, formatSentiment } from "@/features/reporting/competitive-summary"
import type { VisibilityReport } from "@/features/reporting/types"
import { getBrandLogo } from "@/lib/brand-assets"

export function VeloraCompetitiveCard({ report }: { report: VisibilityReport }) {
  return (
    <section className="min-w-0 rounded-2xl border bg-card p-5 shadow-[0_14px_40px_-32px_rgba(79,70,229,0.5)]">
      <div>
        <h2 className="font-semibold">Competitive visibility</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {competitiveSummary(report)}
        </p>
      </div>
      <div className="mt-5">
        <InteractiveShareDonut brandName={report.brandName} competitors={report.competitors} />
      </div>
      <div className="mt-6 min-w-0 overflow-hidden rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow><TableHead>Rank</TableHead><TableHead>Brand</TableHead><TableHead>Coverage</TableHead><TableHead>Sentiment</TableHead><TableHead>Mentions</TableHead><TableHead>Share</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {report.competitors.map((competitor) => (
              <TableRow className={competitor.isCurrentBrand ? "bg-accent/55" : undefined} key={competitor.brand}>
                <TableCell className="font-medium">#{competitor.rank}</TableCell>
                <TableCell className="font-medium">
                  <span className="inline-flex items-center gap-2">
                    <BrandLogo name={competitor.brand} src={getBrandLogo(competitor.brand)} />
                    {competitor.brand}
                    {competitor.isCurrentBrand && <Badge variant="outline">Your brand</Badge>}
                  </span>
                </TableCell>
                <TableCell>{competitor.coverage === null ? "—" : `${competitor.coverage}%`}</TableCell>
                <TableCell>{formatSentiment(competitor.sentiment)}</TableCell>
                <TableCell>{competitor.mentions ?? "—"}</TableCell>
                <TableCell>{competitor.shareOfVoice === null ? "—" : `${competitor.shareOfVoice}%`}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  )
}
