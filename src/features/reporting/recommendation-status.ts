import type { SurfaceSummary } from "./types"

export type SurfaceStanding = {
  id: string
  label: string
  named: number | null
  namedNumerator: number | null
  namedDenominator: number | null
  recommended: number | null
  recommendedNumerator: number | null
  labelledAnswers: number | null
  absent: number | null
}

/**
 * Named and absent share one denominator (answers that name the brand, or do not).
 * Recommended uses labelled answers only, so it is not the remainder of the other two.
 */
export function surfaceStanding(surface: SurfaceSummary): SurfaceStanding {
  const named = surface.availability === "available" ? surface.named ?? null : null
  return {
    id: surface.id,
    label: surface.fake ? `${surface.label} · fake` : surface.label,
    named: named?.score ?? null,
    namedNumerator: named?.numerator ?? null,
    namedDenominator: named?.denominator ?? null,
    recommended: surface.recommended ? surface.recommended.score : null,
    recommendedNumerator: surface.recommended ? surface.recommended.numerator : null,
    labelledAnswers: surface.recommended ? surface.recommended.denominator : null,
    absent: named ? named.denominator - named.numerator : null,
  }
}
