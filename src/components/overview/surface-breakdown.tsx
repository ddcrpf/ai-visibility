import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { JUDGE_UNCHECKED, SMALL_COUNT } from "@/features/reporting/headline-copy"
import type { SurfaceSummary } from "@/features/reporting/types"
import { surfaceLogos } from "@/lib/brand-assets"

export function SurfaceBreakdown({ surfaces }: { surfaces: SurfaceSummary[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Recommended by assistant</CardTitle>
        <CardDescription>
          Each assistant is scored on its own. Recommended is the headline. Named is shown beside it.
          {surfaces.some((surface) => surface.recommended) ? ` ${JUDGE_UNCHECKED}` : ""}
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
                    ? ((surface.recommended.decided ?? surface.recommended.answers) < SMALL_COUNT
                      ? `${surface.recommended.decided ?? surface.recommended.answers} decided`
                      : `Recommended ${surface.recommended.score}`)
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
                {surface.recommended && (surface.recommended.decided ?? surface.recommended.answers) >= SMALL_COUNT && surface.recommended.score !== null && (
                  <div
                    aria-label={`${surface.label} recommended ${surface.recommended.score} out of 100`}
                    className="h-2.5 overflow-hidden rounded-full bg-muted"
                    role="img"
                  >
                    <div className="h-full rounded-full bg-primary" style={{ width: `${surface.recommended.score}%` }} />
                  </div>
                )}
                {surface.named && (
                  <p className="mt-2 text-sm text-muted-foreground">
                    Named: {surface.named.score === null ? "—" : surface.named.answers < SMALL_COUNT ? `${Math.round((surface.named.score / 100) * surface.named.answers)} of ${surface.named.answers}` : surface.named.score}
                    {surface.named.answers >= SMALL_COUNT ? ` from ${surface.named.answers} answers` : ""}
                  </p>
                )}
                {surface.recommended && (
                  <p className="mt-2 text-sm">
                    Recommended in {surface.recommended.answers} labelled answers
                    {surface.recommended.range && ` (simulated range ${surface.recommended.range.low} to ${surface.recommended.range.high})`}.
                    {" "}{JUDGE_UNCHECKED}
                  </p>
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
