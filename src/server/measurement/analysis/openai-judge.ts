import { postJson } from "../connectors/http"
import { joinText, records, tokenCount } from "../connectors/json-guards"
import type { EntitySpec } from "./entities"
import {
  JUDGE_MAX_TOKENS, JUDGE_SCHEMA, JUDGE_SYSTEM, JudgeLabelError, judgeUserMessage, labelsFromParsed,
  stripHighlightMarkers, usageOrWorstCase, type JudgeResult, type JudgeUsage,
} from "./recommendation-judge"

const RESPONSES_URL = "https://api.openai.com/v1/responses"

export type OpenAIJudgeConfig = { apiKey: string; model: string; fetchImpl?: typeof fetch; timeoutMs?: number }

function outputText(json: unknown): string {
  const output = records((json as { output?: unknown } | null)?.output)
  return joinText(output.flatMap((item) => records(item.content)).filter((part) => part.type === "output_text"))
}

function usageFrom(json: unknown): JudgeUsage {
  const field = (json as { usage?: { input_tokens?: unknown; output_tokens?: unknown } } | null)?.usage
  return { inputTokens: tokenCount(field?.input_tokens), outputTokens: tokenCount(field?.output_tokens) }
}

/** Same codebook and schema as the Anthropic judge, on the OpenAI Responses API, so one key can label a run. */
export async function judgeAnswerOpenAI(
  config: OpenAIJudgeConfig, question: string, answer: string, entities: readonly EntitySpec[], need?: string,
): Promise<JudgeResult> {
  const cleaned = stripHighlightMarkers(answer)
  const { json } = await postJson(config.fetchImpl ?? fetch, RESPONSES_URL, {
    headers: { Authorization: `Bearer ${config.apiKey}` },
    body: {
      model: config.model,
      max_output_tokens: JUDGE_MAX_TOKENS,
      store: false,
      input: [
        { role: "system", content: JUDGE_SYSTEM },
        { role: "user", content: judgeUserMessage(question, cleaned, entities, need) },
      ],
      text: { format: { type: "json_schema", name: "answer_labels", strict: true, schema: JUDGE_SCHEMA } },
    },
    timeoutMs: config.timeoutMs ?? 60_000,
  })
  const usage = usageOrWorstCase(usageFrom(json))
  const status = (json as { status?: unknown } | null)?.status
  try {
    if (status === "incomplete") throw new Error("judge stopped with incomplete")
    return { labels: labelsFromParsed(JSON.parse(outputText(json)) as never, cleaned, entities, config.model), usage }
  } catch (error) {
    if (error instanceof JudgeLabelError) throw error
    const message = error instanceof Error ? error.message : String(error)
    throw new JudgeLabelError(message, usage, { cause: error })
  }
}
