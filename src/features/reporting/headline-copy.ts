/** Counts below this are shown as counts only. */
export const SMALL_COUNT = 20

export const JUDGE_UNCHECKED =
  "The judge has not been checked against human labels."

export const JUDGE_OFF_HELP =
  "Recommended: not measured yet. Turn the judge on with APP_JUDGE_ENABLED=true and ANTHROPIC_API_KEY, then run the measurement again. That makes paid calls."

export const RANGE_EXPLANATION =
  "The range is the middle 95% of 4,000 re-draws of the labelled answers, keeping the same need, wording and city weights. It covers how much the score could move if the same questions were asked again. It does not cover which questions were chosen, or mistakes in the labels."

export const OLD_SNAPSHOT_NO_INDEX =
  "Recommended: not measured yet. This snapshot has no need-weighted recommended score."

export const SCORE_UNAVAILABLE =
  "Recommended: score not available, some questions have no decided answer yet"

export const NO_CLEAR_ANSWERS =
  "Recommended: no clear answers yet"

export const NEED_WEIGHT_NOTE =
  "The score weights each need equally, so it can differ from the raw share of answers."

export function recommendedIn(numerator: number, denominator: number): string {
  if (denominator === 0) return NO_CLEAR_ANSWERS
  return `Recommended in ${numerator} of ${denominator} answers`
}

export function recommendedTableCount(numerator: number, denominator: number): string {
  if (denominator === 0) return NO_CLEAR_ANSWERS
  return `${numerator} of ${denominator}`
}

export function namedIn(numerator: number, denominator: number, needWeighted = false): string {
  return needWeighted
    ? `Named in ${numerator} of ${denominator} answers, need-weighted`
    : `Named in ${numerator} of ${denominator} answers`
}

export function absentIn(namedNumerator: number, denominator: number): string {
  return `Absent in ${denominator - namedNumerator} of ${denominator} answers`
}

export function coverageSentence(unlabelled: number, unclear: number): string | null {
  if (unlabelled <= 0 && unclear <= 0) return null
  if (unlabelled > 0 && unclear > 0) {
    return `${unlabelled} ${unlabelled === 1 ? "answer is" : "answers are"} not labelled, and ${unclear} labelled ${unclear === 1 ? "answer was" : "answers were"} unclear and left out of the count.`
  }
  if (unlabelled > 0) return `${unlabelled} ${unlabelled === 1 ? "answer is" : "answers are"} not labelled.`
  return `${unclear} labelled ${unclear === 1 ? "answer was" : "answers were"} unclear and left out of the count.`
}

export function formatIndexRange(range: { low: number; high: number } | null): string | null {
  if (!range) return null
  return `${Math.round(range.low * 100)} to ${Math.round(range.high * 100)}`
}
