/** Counts below this are shown as counts, not as a confident percentage. */
export const SMALL_COUNT = 20

export const JUDGE_UNCHECKED =
  "The judge has not been checked against human labels."

export const JUDGE_OFF_HELP =
  "Recommended: not measured yet. Turn the judge on with APP_JUDGE_ENABLED=true and ANTHROPIC_API_KEY, then run the measurement again. That makes paid calls."

export const RANGE_EXPLANATION =
  "The range is the middle 95% of 4,000 re-draws of the labelled answers, keeping the same need, wording and city weights. It covers how much the score could move if the same questions were asked again. It does not cover which questions were chosen, or mistakes in the labels."

export const OLD_SNAPSHOT_NO_INDEX =
  "Recommended: not measured yet. This snapshot has no need-weighted recommended score."

export function formatShare(numerator: number, denominator: number): string {
  if (denominator <= 0) return "no labelled answers"
  if (denominator < SMALL_COUNT) return `${numerator} of ${denominator}`
  const percent = Math.round((numerator / denominator) * 100)
  return `${percent}% (${numerator} of ${denominator})`
}

export function formatIndexPercent(value: number | null): string {
  return value === null ? "—" : `${Math.round(value * 100)}`
}

export function formatIndexRange(range: { low: number; high: number } | null): string | null {
  if (!range) return null
  return `${Math.round(range.low * 100)} to ${Math.round(range.high * 100)}`
}
