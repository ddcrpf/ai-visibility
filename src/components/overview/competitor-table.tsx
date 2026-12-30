import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { competitiveSummary, formatSentiment } from "@/features/reporting/competitive-summary"
import type { VisibilityReport } from "@/features/reporting/types"
import { getBrandLogo } from "@/lib/brand-assets"

export function CompetitorTable({ report }: { report: VisibilityReport }) {
  const unavailable = report.surfaces.filter((surface) => surface.availability === "unavailable")

  return (
    <Card>
      <CardHeader>
        <CardTitle>Rivals by named coverage</CardTitle>
        <CardDescription>
          {competitiveSummary(report)} These ranks use named coverage, not recommended. Recommended is scored for the brand only.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {unavailable.map((surface) => (
          <p className="mb-3 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground" key={surface.id}>
            {surface.explanation}
          </p>
        ))}
        <ShareOfVoiceChart brandName={report.brandName} competitors={report.competitors} />
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Rank</TableHead>
              <TableHead>Brand</TableHead>
              <TableHead>Named</TableHead>
              <TableHead>Sentiment</TableHead>
              <TableHead>Mentions</TableHead>
              <TableHead>Share of voice</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {report.competitors.map((competitor) => (
              <TableRow className={competitor.isCurrentBrand ? "bg-accent/60" : undefined} key={competitor.brand}>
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
      </CardContent>
    </Card>
  )
}
import { BrandLogo } from "@/components/brand/brand-logo"
import { ShareOfVoiceChart } from "@/components/overview/share-of-voice-chart"
