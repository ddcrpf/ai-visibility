import type { VisibilityReport } from "./types"

export function competitiveSummary(report: VisibilityReport): string {
  const current = report.competitors.find((competitor) => competitor.isCurrentBrand)
  if (!current) return "Competitive visibility is not available for this report."
  const measured = report.competitors.filter((competitor) => competitor.shareOfVoice !== null)
  const leader = [...measured].sort((a, b) => (b.shareOfVoice ?? 0) - (a.shareOfVoice ?? 0))[0]
  if (current.shareOfVoice !== null && leader && measured.length === report.competitors.length) {
    return `Your brand ranks #${current.rank} with ${current.shareOfVoice}% share of voice. ${leader.brand} leads at ${leader.shareOfVoice}%.`
  }
  if (current.coverage === null) return "Named coverage is not available because no target published results."
  return `Your brand ranks #${current.rank} of ${report.competitors.length} by named coverage at ${current.coverage}%. Competitor share of voice is not measured yet.`
}

export function formatSentiment(value: number | null): string {
  if (value === null) return "—"
  return `${value > 0 ? "+" : ""}${value}`
}
