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

/** Below 40% is a surprise. 40% to 60% is about half. Above 60% is most. */
export const HALF_LOW = 0.4
export const HALF_HIGH = 0.6
/** Kept so older notes still resolve. Surprise wording now uses HALF_LOW. */
export const MINORITY_CUTOFF = HALF_LOW

export function roundedShare(sameTopPick: number, otherCount: number): number {
  if (otherCount <= 0) return 0
  return Math.round((sameTopPick / otherCount) * 100) / 100
}

export function guessBand(share: number): "few" | "half" | "most" {
  if (share < HALF_LOW) return "few"
  if (share > HALF_HIGH) return "most"
  return "half"
}

export function isMinorityPick(sameTopPick: number, otherCount: number): boolean {
  return otherCount > 0 && guessBand(roundedShare(sameTopPick, otherCount)) === "few"
}

export function isMajorityPick(sameTopPick: number, otherCount: number): boolean {
  return otherCount > 0 && guessBand(roundedShare(sameTopPick, otherCount)) === "most"
}

export function formatShare(count: number, total: number, band: SampleBand): string | null {
  if (band === "hidden" || total <= 0) return null
  if (band === "counts") return `${count} of ${total}`
  return `${formatSharePercent(count, total)} of ${total}`
}

/** One percentage label for the page, card, alt text and share text. */
export function formatSharePercent(count: number, total: number, surface: "page" | "card" = "page"): string {
  if (total <= 0 || count <= 0) return "0%"
  if (count >= total) return "100%"
  const pct = Math.round((count / total) * 100)
  if (pct <= 0) return surface === "card" ? "<1%" : "Less than 1%"
  if (pct >= 100) return surface === "card" ? ">99%" : "More than 99%"
  return `${pct}%`
}

export function sharePercentValue(count: number, total: number): number {
  if (total <= 0) return 0
  return (count / total) * 100
}
