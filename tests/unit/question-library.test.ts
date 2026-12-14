import { describe, expect, it } from "vitest"

import { CATEGORIES, generateQuestions, namesAny } from "@/lib/question-library/generate"
import { BUYER_INTENTS, type LibraryInput } from "@/lib/question-library/types"
import { createMeasurementPlan } from "@/server/measurement/planner"
import type { MeasurementTarget } from "@/server/measurement/contracts"

const base: LibraryInput = {
  categoryId: "pharmacy", brand: "Acme Pharmacy", competitors: ["PharmEasy", "Apollo 24|7"], useCases: [], audiences: [], hinglish: false,
}

function inputsForEveryCategory(hinglish: boolean): LibraryInput[] {
  return CATEGORIES.map((category) => ({
    ...base, categoryId: category.id, categoryLabel: "running shoes", audiences: ["senior citizens"], hinglish,
  }))
}

describe("question library templates", () => {
  it("keeps the brand out of every discovery and use-case template and marks branded templates as comparison or trust", () => {
    for (const category of CATEGORIES) {
      for (const template of category.templates) {
        for (const wording of [template.en, template.hi]) {
          if (template.intent === "discovery" || template.intent === "use-case" || template.intent === "local") {
            expect(wording, template.id).not.toContain("{brand}")
          }
          if (template.intent === "comparison") expect(wording, template.id).toContain("{brand}")
        }
        expect(template.en.includes("{brand}"), template.id).toBe(template.hi.includes("{brand}"))
        expect(template.id.startsWith(`${template.intent}.`), template.id).toBe(true)
      }
    }
  })

  it("covers every intent in each launch category, with the city in the text of local questions", () => {
    for (const category of CATEGORIES) {
      for (const intent of BUYER_INTENTS) expect(category.templates.some((t) => t.intent === intent), `${category.id} ${intent}`).toBe(true)
      for (const template of category.templates.filter((t) => t.intent === "local")) {
        expect(template.en).toContain("{city}")
        expect(template.hi).toContain("{city}")
      }
    }
  })
})

describe("generateQuestions", () => {
  it("never names the brand in a discovery-kind question, even through a customer use case", () => {
    const questions = generateQuestions({ ...base, useCases: ["Acme Pharmacy refills", "diabetes medicines"], hinglish: true })
    const organic = questions.filter((question) => question.kind === "discovery")
    expect(organic.length).toBeGreaterThan(10)
    expect(organic.filter((question) => namesAny(question.text, ["Acme Pharmacy"]))).toEqual([])
    expect(questions.filter((question) => question.intent === "comparison").every((q) => q.kind === "recognition")).toBe(true)
    for (const input of inputsForEveryCategory(true)) {
      for (const question of generateQuestions(input)) {
        if (question.kind === "discovery") expect(namesAny(question.text, ["Acme Pharmacy"]), question.text).toBe(false)
      }
    }
  })

  it("names the brand and one configured competitor in comparison questions", () => {
    const comparison = generateQuestions(base).filter((question) => question.intent === "comparison")
    expect(comparison[0].text).toBe("Acme Pharmacy vs PharmEasy: which is better for ordering medicines online?")
    expect(comparison.every((question) => question.text.includes("Acme Pharmacy"))).toBe(true)
    expect(comparison.map((question) => question.intentId)).toContain("pharmacy.comparison.better-for:apollo-24-7")
  })

  it("leaves only the {city} placeholder unfilled and keeps it in local questions", () => {
    for (const input of inputsForEveryCategory(true)) {
      for (const question of generateQuestions(input)) {
        expect(question.text.replaceAll("{city}", ""), question.text).not.toMatch(/[{}]/)
        if (question.intent === "local") expect(question.text).toContain("{city}")
      }
    }
  })

  it("dedupes slot values case-insensitively, caps them at three and drops repeated wordings", () => {
    const questions = generateQuestions({
      ...base, competitors: ["PharmEasy", "pharmeasy ", "Netmeds", "Apollo", "MedPlus"], useCases: ["Diabetes medicines", "diabetes  medicines"],
    })
    const versus = questions.filter((question) => question.intentId.startsWith("pharmacy.comparison.better-for:"))
    expect(versus.map((question) => question.intentId)).toEqual([
      "pharmacy.comparison.better-for:pharmeasy", "pharmacy.comparison.better-for:netmeds", "pharmacy.comparison.better-for:apollo",
    ])
    expect(questions.filter((question) => question.intentId.includes("diabetes"))).toHaveLength(2)
    const texts = questions.map((question) => question.text.toLowerCase())
    expect(new Set(texts).size).toBe(texts.length)
    expect(new Set(questions.map((question) => question.key)).size).toBe(questions.length)
  })

  it("defaults to 8-12 selected questions with at most 8 candidates per intent", () => {
    for (const input of [...inputsForEveryCategory(false), ...inputsForEveryCategory(true)]) {
      const questions = generateQuestions(input)
      const selected = questions.filter((question) => question.selected)
      expect(selected.length, input.categoryId).toBeGreaterThanOrEqual(8)
      expect(selected.length, input.categoryId).toBeLessThanOrEqual(12)
      for (const intent of BUYER_INTENTS) expect(questions.filter((q) => q.intent === intent).length).toBeLessThanOrEqual(8)
    }
  })

  it("tags Hinglish wordings as hi-Latn only when asked, sharing the intent of their English wording", () => {
    expect(generateQuestions(base).every((question) => question.language === "en")).toBe(true)
    const questions = generateQuestions({ ...base, hinglish: true })
    const hinglish = questions.filter((question) => question.language === "hi-Latn")
    expect(hinglish.length).toBeGreaterThan(0)
    expect(hinglish.map((question) => question.text)).toContain("{city} mein sabse fast medicine delivery kaun karta hai?")
    for (const question of hinglish) {
      const english = questions.find((other) => other.intentId === question.intentId && other.language === "en")
      expect(english?.kind).toBe(question.kind)
    }
  })

  it("asks the generic fallback about what the customer sells, and skips it until that is given", () => {
    expect(generateQuestions({ ...base, categoryId: "other" })).toEqual([])
    const questions = generateQuestions({ ...base, categoryId: "other", categoryLabel: "running shoes", useCases: ["marathon training"] })
    expect(questions.map((question) => question.text)).toContain("For marathon training, which brand of running shoes is best?")
  })
})

describe("city placement", () => {
  const target: MeasurementTarget = {
    key: "t", connectorId: "t", connectorVersion: "1", sourceClass: "provider-api", model: null, enabled: true,
    markets: ["IN"], languages: ["en"], supportsCitations: true,
  }
  const request = {
    runId: "r", organizationId: "o", studyVersionId: "s", market: "IN", language: "en", targetSelection: ["t"],
    repetitions: 1, maxTasks: 10,
    questions: [{ id: "q1", text: "Which pharmacy delivers medicines fastest in {city}?" }, { id: "q2", text: "Best medicine app?" }],
  }

  it("asks each city's task with that city's name and leaves national questions unchanged", () => {
    const plan = createMeasurementPlan({ ...request, cities: ["delhi", "bengaluru"] }, [target])
    expect(plan.tasks.map((task) => task.questionText)).toEqual([
      "Which pharmacy delivers medicines fastest in Delhi?", "Which pharmacy delivers medicines fastest in Bengaluru?",
      "Best medicine app?", "Best medicine app?",
    ])
  })

  it("refuses a {city} question in a plan without cities", () => {
    expect(() => createMeasurementPlan(request, [target])).toThrow(/city/)
  })
})
