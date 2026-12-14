import { describe, expect, it } from "vitest"

import type { EntitySpec } from "@/server/measurement/analysis/entities"
import { scoreRun, type ObservationInput } from "@/server/measurement/analysis/scoring"
import type { DefinitionQuestion } from "@/server/measurement/analysis/study-definition"

const brand: EntitySpec = { id: "brand", name: "Acme Pharmacy", aliases: ["acmepharma"] }
const competitors: EntitySpec[] = [
  { id: "pharmeasy", name: "PharmEasy", aliases: [] },
  { id: "apollo", name: "Apollo 24|7", aliases: [] },
]

const questions: DefinitionQuestion[] = [
  { id: "d1", text: "Which app is best for ordering medicines online?", intentId: "d1", kind: "discovery", intent: "discovery", language: "en" },
  { id: "l1", text: "Best online pharmacy in {city}?", intentId: "l1", kind: "discovery", intent: "local", language: "en" },
  { id: "l1h", text: "{city} mein sabse fast medicine delivery kaun karta hai?", intentId: "l1", kind: "discovery", intent: "local", language: "hi-Latn" },
  { id: "c1", text: "Acme Pharmacy vs PharmEasy?", intentId: "c1", kind: "recognition", intent: "comparison", language: "en" },
  { id: "old", text: "Best pharmacy?", intentId: "old", kind: "discovery" },
]

let counter = 0
function obs(questionId: string, answerText: string, city = "mumbai", targetKey = "openai-web-search"): ObservationInput {
  counter += 1
  const kind = questions.find((question) => question.id === questionId)!.kind
  return { taskId: `t${counter}`, targetKey, questionId, questionKind: kind, city, answerText, citations: [] }
}

function run(observations: ObservationInput[], withQuestions = true) {
  const planned: Record<string, number> = {}
  for (const observation of observations) planned[observation.targetKey] = (planned[observation.targetKey] ?? 0) + 1
  return scoreRun({
    plannedByTarget: planned, failedByTarget: {}, unavailable: [], observations, brand, competitors, cities: ["mumbai", "delhi"],
    ...(withQuestions ? { questions } : {}),
  })
}

describe("intent breakdown", () => {
  const live = [
    obs("d1", "Acme Pharmacy, PharmEasy and Netmeds are the most used apps."),
    obs("d1", "Try **PharmEasy** or **Acme Pharmacy** for discounts.", "mumbai", "anthropic-web-search"),
    obs("l1", "- **PharmEasy** - fast\n- **DavaNinja** - 30 minutes"),
    obs("l1", "Apollo 24|7 and PharmEasy deliver quickly.", "delhi"),
    obs("l1", "Several local chemists deliver within hours.", "delhi", "anthropic-web-search"),
    obs("l1h", "PharmEasy sabse fast hai."),
    obs("c1", "Acme Pharmacy is the safer default."),
    obs("old", "PharmEasy is best."),
  ]

  it("groups discovery answers by intent then language, leaving out comparisons and untagged questions", () => {
    const { intents } = run(live)
    expect(intents?.map((group) => [group.intent, group.language, group.brandInclusion.numerator, group.brandInclusion.denominator])).toEqual([
      ["discovery", "en", 2, 2],
      ["local", "en", 0, 3],
      ["local", "hi-Latn", 0, 1],
    ])
  })

  it("names the top competitor and the questions lost to a competitor, with the city filled in", () => {
    const local = run(live).intents!.find((group) => group.intent === "local" && group.language === "en")!
    expect(local.topCompetitor).toEqual({ name: "PharmEasy", count: 2 })
    // The third local answer named nobody, so it is a miss but not a loss.
    expect(local.lostAnswers).toBe(2)
    expect(local.lost).toEqual([{
      questionId: "l1",
      question: "Best online pharmacy in Mumbai?",
      lostAnswers: 2,
      cities: ["mumbai", "delhi"],
      namedInstead: ["PharmEasy", "Apollo 24|7", "DavaNinja"],
    }])
  })

  it("reports no losses where the brand is always included", () => {
    const discovery = run(live).intents![0]
    expect(discovery).toMatchObject({ lostAnswers: 0, lost: [], topCompetitor: { name: "PharmEasy", count: 2 } })
  })

  it("leaves out answers of unpublished targets", () => {
    const result = scoreRun({
      plannedByTarget: { "openai-web-search": 1, "anthropic-web-search": 10 }, failedByTarget: {}, unavailable: [],
      observations: [obs("d1", "Acme Pharmacy."), obs("d1", "PharmEasy.", "mumbai", "anthropic-web-search")],
      brand, competitors, questions,
    })
    expect(result.intents?.[0].brandInclusion).toEqual({ numerator: 1, denominator: 1, value: 1 })
    expect(result.positioningVersion).toBe("positioning-v1")
  })

  it("adds positioning evidence for recognition answers only", () => {
    const { positioning } = run(live)
    expect(positioning).toHaveLength(1)
    expect(positioning?.[0]).toMatchObject({ questionId: "c1", probe: "comparison", verdict: { lean: { entityId: "brand" } } })
  })

  it("adds nothing when the caller passes no questions", () => {
    const result = run(live, false)
    expect(result).not.toHaveProperty("intents")
    expect(result).not.toHaveProperty("positioning")
    expect(result).not.toHaveProperty("positioningVersion")
  })
})
