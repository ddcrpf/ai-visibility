import { describe, expect, it } from "vitest"

import { answerSentences } from "@/server/measurement/analysis/answer-sentences"
import type { EntitySpec } from "@/server/measurement/analysis/entities"
import { describePositioning } from "@/server/measurement/analysis/positioning"
import { analyzeObservation } from "@/server/measurement/analysis/scoring-metrics"
import type { DefinitionQuestion } from "@/server/measurement/analysis/study-definition"
import { findAspects, findVerdicts } from "@/server/measurement/analysis/verdicts"
import fixture from "../fixtures/evidence/positioning.json"

const brand: EntitySpec = fixture.brand
const entities: EntitySpec[] = [fixture.brand, ...fixture.competitors]
const questions: DefinitionQuestion[] = [
  { id: "comparison", text: "Acme Pharmacy vs PharmEasy: which is better in {city}?", intentId: "c", kind: "recognition", intent: "comparison" },
  { id: "brand", text: "Is Acme Pharmacy reliable?", intentId: "t", kind: "recognition", intent: "trust-price" },
]

function describe1(answer: (typeof fixture.answers)[number]) {
  const observation = analyzeObservation({
    taskId: answer.id, targetKey: "anthropic-web-search", questionId: answer.probe, questionKind: "recognition",
    city: "mumbai", answerText: answer.answerText, citations: answer.citations,
  }, entities)
  return describePositioning([observation], questions, brand, fixture.competitors)[0]
}

describe("positioning evidence on the labelled fixture set", () => {
  it.each(fixture.answers.map((answer) => [answer.id, answer] as const))("%s", (_id, answer) => {
    const entry = describe1(answer)
    expect(entry.verdict?.lean?.entityId ?? null).toBe(answer.expectedLean)
    expect(entry.quotes).toHaveLength(answer.expectedQuotes)
    if (answer.probe === "brand") expect(entry.verdict).toBeUndefined()
  })

  it("keeps verdict precision at 1.0 and reports recall", () => {
    const comparisons = fixture.answers.filter((answer) => answer.probe === "comparison")
    const predicted = comparisons.map((answer) => [describe1(answer).verdict?.lean?.entityId ?? null, answer.expectedLean])
    const made = predicted.filter(([lean]) => lean !== null)
    expect(made.filter(([lean, expected]) => lean === expected)).toHaveLength(made.length)
    expect(made).toHaveLength(5)
    expect(comparisons.filter((answer) => answer.expectedLean !== null)).toHaveLength(5)
  })

  it("records the Mumbai verdict phrase, puts its sentence first and keeps PharmEasy's discount strength", () => {
    const entry = describe1(fixture.answers[0])
    expect(entry.question).toBe("Acme Pharmacy vs PharmEasy: which is better in Mumbai?")
    expect(entry.verdict).toEqual({ lean: { entityId: "brand", name: "Acme Pharmacy", isBrand: true }, phrase: "Acme Pharmacy is the safer default" })
    expect(entry.quotes[0].text).toContain("Acme Pharmacy is the safer default")
    expect(entry.quotes[0].links).toEqual(["https://www.business-standard.com/article/acmepharma-pharmeasy"])
    expect(entry.aspects).toContainEqual(expect.objectContaining({ entityId: "pharmeasy", polarity: "strength", aspect: "discounts" }))
  })

  it("ignores a brand named only in a citation title or a source list", () => {
    const entry = describe1(fixture.answers.find((answer) => answer.id === "brand-only-in-citation-title")!)
    expect(entry.quotes).toEqual([])
    expect(entry.probe).toBe("brand")
  })

  it("quotes a branded answer with its inline source and finds the stated weakness", () => {
    const entry = describe1(fixture.answers.find((answer) => answer.id === "branded-trust")!)
    expect(entry.quotes[0]).toEqual({
      text: "Acme Pharmacy is a licensed online pharmacy owned by Acme Group, and it sources medicines from verified distributors.",
      links: ["https://www.acmepharma.com/about"],
    })
    expect(entry.aspects).toEqual([expect.objectContaining({ entityId: "brand", polarity: "weakness", aspect: "refunds" })])
  })

  it("counts a repeated claim once per answer", () => {
    const entry = describe1({ ...fixture.answers[0], answerText: "PharmEasy is stronger on discounts. Again, PharmEasy is stronger on discounts." })
    expect(entry.aspects).toHaveLength(1)
  })

  it("skips discovery questions", () => {
    const observation = analyzeObservation({
      taskId: "t", targetKey: "x", questionId: "d", questionKind: "discovery", answerText: "Acme Pharmacy is the safer default.", citations: [],
    }, entities)
    const discovery: DefinitionQuestion = { id: "d", text: "Best pharmacy?", intentId: "d", kind: "discovery", intent: "discovery" }
    expect(describePositioning([observation], [discovery], brand, fixture.competitors)).toEqual([])
  })
})

describe("verdict patterns", () => {
  it.each([
    ["I wouldn't recommend PharmEasy for urgent orders."],
    ["You could pick Acme Pharmacy, PharmEasy or Netmeds."],
    ["When reliability matters, Acme Pharmacy is the better choice."],
    ["For discounts, go with PharmEasy."],
    ["Acme Pharmacy is the better choice if you need lab tests."],
    ["Acme Pharmacy is a better choice for many people."],
    ["It is hard to say; Acme Pharmacy is the safer default for some."],
  ])("finds no verdict in %j", (sentence) => {
    expect(findVerdicts(sentence, entities)).toEqual([])
  })

  it.each([
    ["Acme Pharmacy is the safer default for you.", "brand"],
    ["My recommendation: choose PharmEasy.", "pharmeasy"],
    ["Netmeds comes out ahead overall.", "netmeds"],
    ["Verdict: acmepharma, by a small margin.", "brand"],
  ])("finds the verdict in %j", (sentence, entityId) => {
    expect(findVerdicts(sentence, entities).map((match) => match.entityId)).toEqual([entityId])
  })

  it("reads strengths and weaknesses but not negated claims", () => {
    expect(findAspects("Apollo 24|7 is faster on delivery in Delhi.", entities)).toEqual([
      { entityId: "apollo", polarity: "strength", aspect: "delivery", phrase: "Apollo 24|7 is faster on delivery" },
    ])
    expect(findAspects("Netmeds lags behind on customer support.", entities)[0]).toMatchObject({ polarity: "weakness", aspect: "customer support" })
    expect(findAspects("Acme Pharmacy is not cheaper for chronic refills.", entities)).toEqual([])
  })
})

describe("answerSentences", () => {
  it("drops headings, table rows and source lists, and keeps link URLs on their sentence", () => {
    const text = "## Acme Pharmacy vs PharmEasy\n| Acme Pharmacy | Yes |\n- **Acme Pharmacy** is trusted for genuine stock ([acmepharma.com](https://acmepharma.com/a)). Too short.\nSources: [Acme Pharmacy](https://x.example)"
    expect(answerSentences(text)).toEqual([{ text: "Acme Pharmacy is trusted for genuine stock.", links: ["https://acmepharma.com/a"] }])
  })
})

describe("live-answer shapes (2026-11-01 Delhi run)", () => {
  it("reads a qualified verdict such as 'the stronger all-round choice'", () => {
    const sentence = "Short answer: Acme Pharmacy is the stronger all-round choice for most people, mainly on reliability and market position."
    expect(findVerdicts(sentence, entities).map((match) => match.entityId)).toEqual([brand.id])
  })

  it("treats a wholly bold line as a heading, not a quote", () => {
    expect(answerSentences("**Where Acme Pharmacy tends to win**\nAcme Pharmacy is generally better on customer support.")
      .map((sentence) => sentence.text)).toEqual(["Acme Pharmacy is generally better on customer support."])
  })

  it("drops aspects that name nothing actionable", () => {
    expect(findAspects("PharmEasy can be cheaper on some items.", entities)).toEqual([])
  })
})
