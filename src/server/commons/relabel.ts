import { brandsForQuestion } from "./catalog"
import { judgeAnswer, LABELS_VERSION, type JudgeConfig } from "../measurement/analysis/recommendation-judge"
import { judgeWorstCaseUsd } from "../measurement/pricing"
import type { CommonsStore } from "./store"
import type { EvidenceType } from "./types"

export type RelabelPlan = {
  answers: number
  worstCaseUsd: number
}

export async function planRelabel(store: CommonsStore, evidenceType: EvidenceType, model: string | null): Promise<RelabelPlan> {
  const rows = (await store.list(evidenceType)).filter((row) => row.moderationStatus === "accepted")
  return { answers: rows.length, worstCaseUsd: rows.length * judgeWorstCaseUsd(model) }
}

export async function relabelStoredAnswers(input: {
  store: CommonsStore
  evidenceType: EvidenceType
  dryRun: boolean
  confirmed: boolean
  capUsd: number | null
  judge: JudgeConfig
}): Promise<{ labelled: number; spentUsd: number; status: string }> {
  const plan = await planRelabel(input.store, input.evidenceType, input.judge.model ?? null)
  if (input.dryRun) return { labelled: 0, spentUsd: 0, status: "dry-run" }
  if (!input.confirmed) return { labelled: 0, spentUsd: 0, status: "needs-confirmation" }
  if (input.capUsd === null || input.capUsd <= 0) throw new Error("A spend cap is required")
  if (plan.worstCaseUsd > input.capUsd) throw new Error("Worst-case cost is over the spend cap")
  const rows = (await input.store.list(input.evidenceType)).filter((row) => row.moderationStatus === "accepted")
  let spent = 0
  let labelled = 0
  for (const row of rows) {
    const reserve = judgeWorstCaseUsd(input.judge.model ?? null)
    if (spent + reserve > input.capUsd) break
    const brands = brandsForQuestion(row.questionId).map((brand) => ({ id: brand.id, name: brand.name, aliases: brand.aliases }))
    const result = await judgeAnswer(input.judge, row.questionText, row.answerText, brands)
    spent += reserve
    await input.store.saveJudgeLabels(row.id, result.labels, LABELS_VERSION)
    labelled += 1
  }
  return { labelled, spentUsd: spent, status: "completed" }
}
