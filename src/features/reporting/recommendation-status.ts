import type { SurfaceSummary } from "./types"

export type SurfaceStanding = {
  id: string
  label: string
  named: number | null
  recommended: number | null
  labelledAnswers: number | null
  absent: number | null
}

/**
 * Named and absent share one denominator (answers that name the brand, or do not).
 * Recommended uses labelled answers only, so it is not the remainder of the other two.
 */
export function surfaceStanding(surface: SurfaceSummary): SurfaceStanding {
  const named = surface.availability === "available"
    ? (surface.named?.score ?? (surface.recommended ? null : surface.score))
    : null
  return {
    id: surface.id,
    label: surface.fake ? `${surface.label} · fake` : surface.label,
    named,
    recommended: surface.recommended ? surface.recommended.score : null,
    labelledAnswers: surface.recommended ? surface.recommended.answers : null,
    absent: named === null ? null : Math.max(0, 100 - named),
  }
}
