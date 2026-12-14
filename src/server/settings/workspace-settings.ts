import { cancelledPlanCopy } from "../billing/cancelled-plan-copy"
import { INTENT_LABELS, type BuyerIntent } from "@/lib/question-library/types"
import type { SessionIdentity } from "../auth/session"
import { getPool, withTransaction } from "../db/pool"
import { latestSubscription, type SubscriptionRow } from "../billing/subscriptions"
import { parseStudyDefinition } from "../measurement/analysis/study-definition"
import { cityById } from "../measurement/cities"
import { readSurfaces } from "../reports/run-progress"

export type WorkspaceStudyScope = {
  brandName: string
  brandAliases: string[]
  competitors: string[]
  market: string
  language: string
  cities: string[]
  surfaces: Array<{ key: string; label: string }>
  questionCount: number
  intents: string[]
}

export type WorkspaceSettings = {
  workspaceName: string
  memberCount: number
  subscription: SubscriptionRow | null
  study: WorkspaceStudyScope | null
}

const MARKET_LABELS: Record<string, string> = {
  IN: "India",
  US: "United States",
  DE: "Germany",
  GB: "United Kingdom",
}

const LANGUAGE_LABELS: Record<string, string> = {
  en: "English",
  hi: "Hindi",
  "hi-Latn": "Hinglish",
  de: "German",
  es: "Spanish",
}

/** Human label for a stored market or language code; unknown codes are shown as the code itself. */
export function scopeLabel(kind: "market" | "language", code: string): string {
  const labels = kind === "market" ? MARKET_LABELS : LANGUAGE_LABELS
  return labels[code] ?? code
}

/** Turns a stored study version definition into the fields Settings shows. Returns null if the definition is unreadable. */
export function studyScopeFromDefinition(
  definition: unknown,
  brandName?: string,
  plannedTargets?: unknown,
): WorkspaceStudyScope | null {
  const study = parseStudyDefinition(definition)
  if (!study) return null
  const intents = [...new Set(study.questions.flatMap((question) => {
    const intent = question.intent
    return intent ? [INTENT_LABELS[intent as BuyerIntent] ?? intent] : []
  }))]
  // The study definition lists every target, including disabled ones the run recorded as unavailable. When the latest
  // run's plan is known, show only the targets that plan actually ran. With no run, fall back to the definition.
  const surfaces = plannedTargets === undefined || plannedTargets === null
    ? readSurfaces(study.targetKeys.map((key) => ({ key })))
    : readSurfaces(plannedTargets)
  return {
    brandName: brandName?.trim() || study.brand.name,
    brandAliases: study.brand.aliases.filter((alias) => alias.trim() !== ""),
    competitors: study.competitors.map((competitor) => competitor.name),
    market: scopeLabel("market", study.market),
    language: scopeLabel("language", study.language),
    cities: (study.cities ?? []).map((id) => cityById(id)?.name ?? id),
    surfaces,
    questionCount: study.questions.length,
    intents,
  }
}

type QueryClient = { query: (sql: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }> }

/**
 * The signed-in workspace: its name, member count, latest study if any, and latest subscription.
 * Reads as service_role for the membership count (that table is not visible to authenticated) after checking the org id
 * from the session, so this never returns another tenant's row.
 */
export async function getWorkspaceSettings(identity: SessionIdentity, source = getPool()): Promise<WorkspaceSettings | null> {
  const settings = await withTransaction(async (client) => {
    await client.query("set local role service_role")
    return readWorkspaceSettings(client, identity.organizationId)
  }, source)
  if (!settings) return null
  const subscription = await latestSubscription(identity.organizationId, source).catch(() => null)
  return { ...settings, subscription }
}

export async function readWorkspaceSettings(client: QueryClient, organizationId: string): Promise<Omit<WorkspaceSettings, "subscription"> | null> {
  const result = await client.query(
    `select
       o.name as workspace_name,
       (select count(*)::int from app_private.memberships m where m.organization_id = o.id and m.active) as member_count,
       (select row_to_json(v) from (
          select b.name as brand_name, sv.definition,
                 (select r.plan -> 'targets'
                    from public.measurement_runs r
                   where r.study_version_id = sv.id and r.organization_id = sv.organization_id
                   order by r.created_at desc
                   limit 1) as plan_targets
          from public.study_versions sv
          join public.studies s on s.id = sv.study_id and s.organization_id = sv.organization_id
          join public.brands b on b.id = s.brand_id and b.organization_id = s.organization_id
          where sv.organization_id = o.id
          order by sv.created_at desc
          limit 1
       ) v) as study
     from public.organizations o
     where o.id = $1`,
    [organizationId],
  )
  const row = result.rows[0]
  if (!row) return null
  const studyRow = row.study as { brand_name?: unknown; definition?: unknown; plan_targets?: unknown } | null
  return {
    workspaceName: String(row.workspace_name),
    memberCount: Number(row.member_count ?? 0),
    study: studyRow
      ? studyScopeFromDefinition(
          studyRow.definition,
          typeof studyRow.brand_name === "string" ? studyRow.brand_name : undefined,
          studyRow.plan_targets ?? null,
        )
      : null,
  }
}

export function planStatusLabel(subscription: SubscriptionRow | null): { plan: string; status: string } {
  if (!subscription) return { plan: "No plan", status: "This workspace has not subscribed yet." }
  const plan = subscription.planId === "growth" ? "Growth" : "Starter"
  const until = subscription.currentPeriodEnd ? new Date(subscription.currentPeriodEnd).toLocaleDateString("en-IN") : null
  switch (subscription.status) {
    case "active":
      return {
        plan,
        status: subscription.cancelScheduledAt
          ? `Active until ${until ?? "the period end"}, and will not renew.`
          : `Active${until ? ` until ${until}` : ""}.`,
      }
    case "pending":
      return { plan, status: "Checkout is open. Payment has not been recorded yet." }
    case "past_due":
      return { plan, status: "The last payment failed. Update the payment method from the Paddle receipt email." }
    case "paused":
      return { plan, status: "Paused." }
    case "cancelled":
      return { plan, status: cancelledPlanCopy("Cancelled", subscription.currentPeriodEnd) }
  }
}
