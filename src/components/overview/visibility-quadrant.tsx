import { BrandLogo } from "@/components/brand/brand-logo"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { CompetitorSummary } from "@/features/reporting/types"
import { getBrandLogo } from "@/lib/brand-assets"

export function VisibilityQuadrant({ competitors }: { competitors: CompetitorSummary[] }) {
  const plotted = competitors.flatMap((competitor) =>
    competitor.positiveFraming === null || competitor.coverage === null || competitor.mentions === null
      ? []
      : [{ ...competitor, positiveFraming: competitor.positiveFraming, coverage: competitor.coverage, mentions: competitor.mentions }],
  )

  return (
    <Card>
      <CardHeader>
        <CardTitle>Visibility position</CardTitle>
        <CardDescription>
          Bubble size represents mention volume. Position combines coverage with positive framing.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {plotted.length === 0 ? (
          <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">Not yet measured: positive framing is not part of this report.</p>
        ) : (
        <div className="grid grid-cols-[20px_minmax(0,1fr)] gap-2">
          <span className="self-center whitespace-nowrap text-xs text-muted-foreground [writing-mode:vertical-rl] rotate-180">Positive framing 0–100</span>
          <div>
            <div className="relative h-64 border-b border-l bg-[linear-gradient(to_right,var(--border)_1px,transparent_1px),linear-gradient(to_bottom,var(--border)_1px,transparent_1px)] bg-[size:25%_25%]">
              {plotted.map((competitor) => (
                <div
                  aria-label={`${competitor.brand}: coverage ${competitor.coverage}, positive framing ${competitor.positiveFraming}, ${competitor.mentions} mentions`}
                  className="absolute grid -translate-x-1/2 translate-y-1/2 place-items-center rounded-full border-2 border-white bg-primary/80 text-[10px] font-semibold text-primary-foreground shadow-md"
                  key={competitor.brand}
                  role="img"
                  style={{
                    bottom: `${competitor.positiveFraming}%`,
                    left: `${competitor.coverage}%`,
                    width: `${Math.max(38, competitor.mentions)}px`,
                    height: `${Math.max(38, competitor.mentions)}px`,
                  }}
                >
                  <BrandLogo decorative name={competitor.brand} size="xs" src={getBrandLogo(competitor.brand)} />
                </div>
              ))}
            </div>
            <p className="mt-2 text-center text-xs text-muted-foreground">Question coverage 0–100</p>
          </div>
        </div>
        )}
        <table aria-label="Visibility position data" className="sr-only">
          <thead><tr><th>Brand</th><th>Coverage</th><th>Positive framing</th><th>Mentions</th></tr></thead>
          <tbody>
            {competitors.map((competitor) => (
              <tr key={competitor.brand}>
                <td>{competitor.brand}</td><td>{competitor.coverage ?? "—"}</td><td>{competitor.positiveFraming ?? "—"}</td><td>{competitor.mentions ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  )
}
