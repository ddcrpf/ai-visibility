import { describe, expect, it } from "vitest"

import { cityNamedComparisonStaysInCity, compareAnswer, summarizeResults } from "@/server/commons/compare"
import { exampleSeedRows } from "@/server/commons/seed"
import { sampleBand } from "@/server/commons/thresholds"
import { SUBMITTER_LABELS_VERSION, type StoredAnswer } from "@/server/commons/types"

function row(overrides: Partial<StoredAnswer> & Pick<StoredAnswer, "id" | "cityId" | "cityName" | "countryCode" | "countryName">): StoredAnswer {
  return {
    schemaVersion: "commons-v1",
    questionId: "example-oily-sunscreen",
    questionVersion: 1,
    questionText: "Which sunscreen should I buy for oily skin?",
    questionKind: "same-wording",
    answerText: "Harbor Gel is a good sunscreen for oily skin.",
    assistant: "chatgpt",
    answeredOn: "2026-12-01",
    evidenceType: "example",
    labels: {
      labelsVersion: SUBMITTER_LABELS_VERSION,
      labelledBy: "submitter",
      brands: [{ id: "harbor", name: "Harbor", known: true, recommended: "yes", topPick: true }],
    },
    labelsVersion: SUBMITTER_LABELS_VERSION,
    labelledBy: "submitter",
    judgeLabels: null,
    judgeLabelsVersion: null,
    moderationStatus: "accepted",
    moderationReason: null,
    deleteCodeHash: null,
    unknownBrandsPending: false,
    signedIn: null,
    consentNoticeVersion: null,
    modelName: null,
    headlineRule: "top-pick-v1",
    reviewFlag: null,
    ...overrides,
  }
}

describe("sample thresholds", () => {
  it("hides under 10, counts from 10 to 29, and percentages from 30", () => {
    expect(sampleBand(0)).toBe("hidden")
    expect(sampleBand(9)).toBe("hidden")
    expect(sampleBand(10)).toBe("counts")
    expect(sampleBand(29)).toBe("counts")
    expect(sampleBand(30)).toBe("percent")
  })
})

describe("comparison groups", () => {
  const seed = exampleSeedRows()

  it("uses city, then country, then everyone, and never mixes evidence types", () => {
    const mumbai = summarizeResults(seed, {
      evidenceType: "example",
      questionId: "example-oily-sunscreen",
      questionKind: "same-wording",
      cityId: "1275339",
      cityName: "Mumbai",
      countryCode: "IN",
      countryName: "India",
    })
    expect(mumbai.groupKind).toBe("city")
    expect(mumbai.band).toBe("percent")
    expect(mumbai.answerCount).toBe(84)
    expect(mumbai.canSayDiffersByCity).toBe(true)

    const pune = summarizeResults(seed, {
      evidenceType: "example",
      questionId: "example-oily-sunscreen",
      questionKind: "same-wording",
      cityId: "1259229",
      cityName: "Pune",
      countryCode: "IN",
      countryName: "India",
    })
    expect(pune.answerCount).toBeGreaterThanOrEqual(10)
    expect(["country", "everyone"]).toContain(pune.groupKind)

    const volunteer = summarizeResults(seed, {
      evidenceType: "volunteer",
      questionId: "example-oily-sunscreen",
      questionKind: "same-wording",
      cityId: "1275339",
      cityName: "Mumbai",
      countryCode: "IN",
      countryName: "India",
    })
    expect(volunteer.answerCount).toBe(0)
  })

  it("keeps city-named questions inside the city and never treats a country pick as the finding", () => {
    const cafe = summarizeResults(seed, {
      evidenceType: "example",
      questionId: "example-cafe-in-city",
      questionKind: "city-named",
      cityId: "1279233",
      cityName: "Ahmedabad",
      countryCode: "IN",
      countryName: "India",
    })
    expect(cityNamedComparisonStaysInCity(cafe)).toBe(true)
    expect(cafe.groupKind).toBe("city-progress")
    expect(cafe.canSayDiffersByCity).toBe(false)
    expect(cafe.band).toBe("hidden")
  })

  it("does not count held answers", () => {
    const held = row({
      id: "held-1",
      cityId: "1275339",
      cityName: "Mumbai",
      countryCode: "IN",
      countryName: "India",
      moderationStatus: "held",
      moderationReason: "link",
    })
    const summary = summarizeResults([held], {
      evidenceType: "example",
      questionId: "example-oily-sunscreen",
      questionKind: "same-wording",
      cityId: "1275339",
      cityName: "Mumbai",
      countryCode: "IN",
      countryName: "India",
    })
    expect(summary.answerCount).toBe(0)
  })

  it("writes a comparison sentence from stored labels", () => {
    const mine = seed.find((item) => item.cityId === "1275339" && item.questionId === "example-oily-sunscreen")!
    const comparison = compareAnswer(mine, seed)
    expect(comparison.sentence).toMatch(/others/)
    expect(comparison.sentence).not.toMatch(/people in Mumbai/)
    expect(comparison.group.answerCount).toBe(83)
  })
})
