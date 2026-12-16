import type { Pool } from "pg"
import { createPgRpcClient } from "../../db/rpc-client"
import { NO_ANSWER_SHOWN } from "../contracts"
import { LABELS_VERSION, judgeAnswer, type AnswerLabels, type JudgeConfig } from "./recommendation-judge"
import type { StudyDefinition } from "./study-definition"

type Env = Partial<Record<string, string | undefined>>
/** Labels one answer; tests pass a function, production passes the judge's configuration. */
export type AnswerJudge = (question: string, answer: string, need?: string) => Promise<AnswerLabels>

const CONCURRENT_JUDGE_CALLS = 6

const UNLABELLED = `
  select t.id, t.question_id, t.input->>'questionText' as question, o.observation->>'answerText' as answer
  from public.measurement_tasks t
  join public.measurement_observations o on o.task_id = t.id
  left join public.measurement_answer_labels l on l.task_id = t.id and l.labels_version = $3
  where t.run_id = $1 and t.organization_id = $2 and l.task_id is null
  order by t.id`

/** The judge is off unless switched on, so tests and fake runs never make paid calls. */
export function judgeFromEnv(env: Env): JudgeConfig | null {
  if (env.APP_JUDGE_ENABLED !== "true" || !env.ANTHROPIC_API_KEY) return null
  return { apiKey: env.ANTHROPIC_API_KEY, ...(env.APP_JUDGE_MODEL ? { model: env.APP_JUDGE_MODEL } : {}) }
}

/**
 * Labels the run's discovery answers that have no label at the current labels version and stores each label. An
 * answer the judge fails on stays unlabelled and is left out of the recommended rate's denominator.
 */
export async function labelRunAnswers(
  pool: Pool, run: { runId: string; organizationId: string }, definition: StudyDefinition, judge: JudgeConfig | AnswerJudge,
): Promise<{ labelled: number; failed: number }> {
  const entities = [definition.brand, ...definition.competitors]
  const label: AnswerJudge = typeof judge === "function"
    ? judge
    : async (question, answer, need) => (await judgeAnswer(judge, question, answer, entities, need)).labels
  const discovery = new Map(definition.questions.filter((question) => question.kind === "discovery").map((question) => [question.id, question.constraints]))
  const { rows } = await pool.query(UNLABELLED, [run.runId, run.organizationId, LABELS_VERSION])
  const queue = rows.filter((row) => discovery.has(String(row.question_id)) && typeof row.answer === "string" && row.answer !== NO_ANSWER_SHOWN)
  const rpc = createPgRpcClient(pool)
  const counts = { labelled: 0, failed: 0 }
  async function drain(): Promise<void> {
    for (let row = queue.shift(); row; row = queue.shift()) {
      try {
        const labels = await label(String(row.question ?? ""), row.answer, discovery.get(String(row.question_id)))
        const result = await rpc.rpc("record_answer_labels", {
          p_task_id: row.id, p_labels_version: labels.labelsVersion, p_model: labels.model, p_labels: labels,
        })
        if (result.error) throw new Error(result.error.message)
        counts.labelled += 1
      } catch {
        counts.failed += 1
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENT_JUDGE_CALLS }, drain))
  return counts
}
