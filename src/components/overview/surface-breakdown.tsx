import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { SCORE_UNAVAILABLE, SMALL_COUNT, namedIn, recommendedIn } from "@/features/reporting/headline-copy"
import type { SurfaceSummary } from "@/features/reporting/types"
import { surfaceLogos } from "@/lib/brand-assets"

export function SurfaceBreakdown({ surfaces }: { surfaces: SurfaceSummary[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Recommended by assistant</CardTitle>
        <CardDescription>
          Each assistant is scored on its own. The count is how many answers recommended the brand.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {surfaces.length === 0 ? (
          <p className="text-sm text-muted-foreground">No assistant was measured in this report.</p>
        ) : surfaces.map((surface) => (
          <div key={surface.id}>
            <div className="mb-2 flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-2 font-medium">
                <BrandLogo name={surface.label} src={surfaceLogos[surface.id]} />
                {surface.label}
                {surface.fake ? " · fake" : ""}
              </span>
              {surface.availability === "available" ? (
                <span className="font-semibold tabular-nums">
                  {surface.recommended
                    ? recommendedIn(surface.recommended.numerator, surface.recommended.denominator)
                    : "Recommended: not measured yet"}
                </span>
              ) : (
                <Badge variant="secondary">
                  {surface.status === "failed" ? "Planned but failed" : "Unavailable"}
                </Badge>
              )}
            </div>
            {surface.availability === "available" ? (
              <>
                {surface.recommended?.score === null && surface.recommended.denominator > 0 && (
                  <p className="text-sm">{SCORE_UNAVAILABLE}</p>
                )}
                {surface.recommended && surface.recommended.score !== null && surface.recommended.denominator >= SMALL_COUNT && (
                  <>
                    <div
                      aria-label={`${surface.label} recommended score ${surface.recommended.score} out of 100`}
                      className="h-2.5 overflow-hidden rounded-full bg-muted"
                      role="img"
                    >
                      <div className="h-full rounded-full bg-primary" style={{ width: `${surface.recommended.score}%` }} />
                    </div>
                    <p className="mt-2 text-sm">Recommended score {surface.recommended.score}</p>
                    {surface.recommended.range && (
                      <p className="text-sm text-muted-foreground">
                        Simulated range {surface.recommended.range.low} to {surface.recommended.range.high}
                      </p>
                    )}
                  </>
                )}
                {surface.named && (
                  <p className="mt-2 text-sm text-muted-foreground">{namedIn(surface.named.numerator, surface.named.denominator, surface.named.index != null)}</p>
                )}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{surface.explanation}</p>
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  )
}
import { BrandLogo } from "@/components/brand/brand-logo"
