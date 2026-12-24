import type { SampleBand } from "./types"

/** Under 10 answers: hide the split. 10 to 29: counts only. 30 or more: percentages. */
export function sampleBand(answerCount: number): SampleBand {
  if (answerCount < 10) return "hidden"
  if (answerCount < 30) return "counts"
  return "percent"
}

/**
 * A group is large enough to compare against when it can show at least counts.
 * That is 10 accepted answers. Below that the comparison falls back.
 */
export function enoughToCompare(answerCount: number): boolean {
  return sampleBand(answerCount) !== "hidden"
}

/** A pick is in the minority only when fewer than half of the other answers named it as the top pick. */
export const MINORITY_CUTOFF = 0.5

export function isMinorityPick(sameTopPick: number, otherCount: number): boolean {
  return otherCount > 0 && sameTopPick / otherCount < MINORITY_CUTOFF
}

export function isMajorityPick(sameTopPick: number, otherCount: number): boolean {
  return otherCount > 0 && sameTopPick / otherCount > MINORITY_CUTOFF
}

export function formatShare(count: number, total: number, band: SampleBand): string | null {
  if (band === "hidden" || total <= 0) return null
  if (band === "counts") return `${count} of ${total}`
  const pct = Math.round((count / total) * 100)
  return `${pct}% of ${total}`
}
