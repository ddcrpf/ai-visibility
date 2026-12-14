/**
 * A cancelled plan. The stored period end is when the paid period ends, not when it was cancelled, so the copy says
 * whether access is still open ("Access until") or already over ("Access ended").
 * `subject` is the plan name ("Growth was cancelled.") or a bare label ("Cancelled.").
 */
export function cancelledPlanCopy(subject: string, periodEnd: string | null, now: Date = new Date()): string {
  const head = subject === "Cancelled" ? "Cancelled." : `${subject} was cancelled.`
  if (!periodEnd) return head
  const end = new Date(periodEnd)
  const label = end.toLocaleDateString("en-IN")
  return end.getTime() > now.getTime() ? `${head} Access until ${label}.` : `${head} Access ended ${label}.`
}
