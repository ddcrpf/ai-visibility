import { INTENT_LABELS } from "@/lib/question-library/types"
import type { IntentGroup } from "@/server/measurement/analysis/scoring"

import type { IntentResult } from "./types"

/** One row per buyer intent and language: inclusion, the top competitor and the most-lost question. */
export function projectIntents(groups: readonly IntentGroup[] | undefined): IntentResult[] | undefined {
  return groups?.map((group) => {
    const lost = group.lost[0]
    const { numerator, denominator, value } = group.brandInclusion
    return {
      id: `${group.intent}:${group.language}`,
      label: INTENT_LABELS[group.intent],
      language: group.language === "hi-Latn" ? "Hinglish" : "English",
      coverage: value === null ? null : Math.round(value * 100),
      included: numerator,
      answers: denominator,
      topCompetitor: group.topCompetitor,
      lostAnswers: group.lostAnswers,
      lostQuestion: lost ? { question: lost.question, namedInstead: lost.namedInstead } : null,
    }
  })
}
