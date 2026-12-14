import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { SurfaceSummary } from "@/features/reporting/types"
import { surfaceLogos } from "@/lib/brand-assets"

export function SurfaceBreakdown({ surfaces }: { surfaces: SurfaceSummary[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Visibility by AI surface</CardTitle>
        <CardDescription>Where your brand appears most consistently in this run.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {surfaces.map((surface) => (
          <div key={surface.id}>
            <div className="mb-2 flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-2 font-medium">
                <BrandLogo name={surface.label} src={surfaceLogos[surface.id]} />
                {surface.label}
              </span>
              {surface.availability === "available" && surface.score !== null ? (
                <span className="font-semibold tabular-nums">
                  {surface.score}
                  {surface.range && (
                    <span className="ml-2 text-sm font-normal text-muted-foreground">
                      likely {surface.range.low} to {surface.range.high}
                    </span>
                  )}
                </span>
              ) : (
                <Badge variant="secondary">Unavailable</Badge>
              )}
            </div>
            {surface.availability === "available" && surface.score !== null ? (
              <div
                aria-label={`${surface.label} visibility ${surface.score} out of 100`}
                className="h-2.5 overflow-hidden rounded-full bg-muted"
                role="img"
              >
                <div className="h-full rounded-full bg-primary" style={{ width: `${surface.score}%` }} />
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">{surface.explanation}</p>
            )}
            {surface.recommended && (
              <p className="mt-2 text-sm">
                Recommended in {surface.recommended.score}% of {surface.recommended.answers} labelled answers
                {surface.recommended.range && ` (likely ${surface.recommended.range.low} to ${surface.recommended.range.high})`}.
              </p>
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  )
}
import { BrandLogo } from "@/components/brand/brand-logo"
