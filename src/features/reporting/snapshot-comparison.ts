import type { VisibilityReport } from "./types"

function change(current: number | null, previous: number | null): number | null {
  return current === null || previous === null ? null : Number((current - previous).toFixed(1))
}

/** Fills the change fields from the previous comparable report; a metric missing from either side stays null. */
export function withChangeSince(report: VisibilityReport, previous: VisibilityReport): VisibilityReport {
  const previousSurfaces = new Map(previous.surfaces.map((surface) => [surface.id, surface]))
  return {
    ...report,
    scoreChange: change(report.score, previous.score),
    metrics: {
      ...report.metrics,
      mentionChange: change(report.metrics.mentions, previous.metrics.mentions),
      positionChange: change(report.metrics.averagePosition, previous.metrics.averagePosition),
      shareOfVoiceChange: change(report.metrics.shareOfVoice, previous.metrics.shareOfVoice),
    },
    surfaces: report.surfaces.map((surface) => ({
      ...surface,
      scoreChange: change(surface.score, previousSurfaces.get(surface.id)?.score ?? null),
    })),
  }
}
