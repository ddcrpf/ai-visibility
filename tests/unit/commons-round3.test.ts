import { describe, expect, it } from "vitest"

import { brandsForQuestion, loadCitiesFile, renderQuestionText, allQuestions } from "@/server/commons/catalog"
import { cardAltText, cardSvg, stackBlocks } from "@/server/commons/cards"
import { assistantSplitLine, compareAnswer, revealHeadline } from "@/server/commons/compare"
import { NOTICE_VERSION } from "@/server/commons/notice"
import { findPersonalDetails, looksLikePhone } from "@/server/commons/privacy"
import { exampleSeedRows } from "@/server/commons/seed"
import { memoryStore } from "@/server/commons/store"
import { submitAnswer } from "@/server/commons/submit"
import { suggestBrands } from "@/server/commons/brands"
import { HALF_HIGH, HALF_LOW, guessBand } from "@/server/commons/thresholds"
import { HEADLINE_RULE, OTHER_NAMES, SCHEMA_VERSION, SUBMITTER_LABELS_VERSION, type StoredAnswer } from "@/server/commons/types"

const consent = {
  consentAccepted: true,
  ageConfirmed: true,
  consentNoticeVersion: NOTICE_VERSION,
}

function volunteer(overrides: Partial<StoredAnswer> & Pick<StoredAnswer, "id">): StoredAnswer {
  return {
    schemaVersion: SCHEMA_VERSION,
    questionId: "example-oily-sunscreen",
    questionVersion: 1,
    questionText: "Which sunscreen should I buy for oily skin?",
    questionKind: "same-wording",
    answerText: "Harbor Gel is a good sunscreen for oily skin and feels light.",
    assistant: "chatgpt",
    cityId: "1275339",
    cityName: "Mumbai",
    countryCode: "IN",
    countryName: "India",
    answeredOn: "2026-12-03",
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
    consentNoticeVersion: NOTICE_VERSION,
    modelName: null,
    headlineRule: HEADLINE_RULE,
    reviewFlag: null,
    ...overrides,
  }
}

const realisticAnswer = `Here are sunscreens for oily skin.

### 1. **Harbor Matte Gel SPF 50** – ₹499 - ₹1,299
- Oil-free, PA++++
- Rated 4.5/5 (12,345 reviews)

### 3. **Zephyr Sun Milk**
- Lightweight milk texture
- Best for humid weather
`

describe("B1: brand suggestions from a realistic pasted answer", () => {
  it("suggests numbered headings and bold names, and skips nested attributes, ratings, prices and sizes", () => {
    const names = suggestBrands(realisticAnswer, brandsForQuestion("example-oily-sunscreen")).map((item) => item.name)
    expect(names).toContain("Harbor")
    expect(names).toContain("Zephyr Sun Milk")
    expect(names).not.toContain("Oil-free")
    expect(names).not.toContain("Rated 4.5/5")
    expect(names.join(" ")).not.toMatch(/499|1,299|SPF 50|PA\+\+\+\+|12,345/)
  })
})

describe("B2: links with long ids are not phone numbers", () => {
  it("ignores digits in URL paths and queries, and still catches tel, wa.me and emails in URLs", () => {
    expect(looksLikePhone("Source: https://example.com/p/9876543210")).toBe(false)
    expect(looksLikePhone("See https://shop.example/item?id=9876543210&sku=1")).toBe(false)
    expect(looksLikePhone("Call tel:+91 98765 43210")).toBe(true)
    expect(looksLikePhone("WhatsApp https://wa.me/919876543210")).toBe(true)
    expect(findPersonalDetails("Profile https://example.com/u/ada@example.com").emails.length).toBeGreaterThan(0)
  })
})

describe("B3: Indian landline numbers", () => {
  it("catches common Indian landline formats", () => {
    expect(looksLikePhone("Office 022 2345 6789")).toBe(true)
    expect(looksLikePhone("Office 022-2345-6789")).toBe(true)
    expect(looksLikePhone("Office (022) 2345 6789")).toBe(true)
    expect(looksLikePhone("Office +91 22 2345 6789")).toBe(true)
  })

  it("does not treat prices, dates, ISBNs, order numbers or ratings as phones", () => {
    for (const text of ["₹499 - ₹1,299", "2024-2025", "ISBN 978-3-16-148410-0", "Order 123456789012", "Rated 4.5/5", "12,345 reviews"]) {
      expect(looksLikePhone(text), text).toBe(false)
    }
  })
})

describe("B4: zero agreement wording", () => {
  it("says none of the others got the same top pick", () => {
    expect(revealHeadline({ yourPublicPick: "Northstar", sameTopPickCount: 0, otherCount: 84, band: "percent" }))
      .toBe("None of 84 others got the same top pick.")
  })
})

describe("B5: surprise wording and guess cut-offs", () => {
  it("uses Only below 40%, About half from 40% to 60%, and Most above 60%", () => {
    expect(HALF_LOW).toBe(0.4)
    expect(HALF_HIGH).toBe(0.6)
    expect(revealHeadline({ yourPublicPick: "Harbor", sameTopPickCount: 32, otherCount: 84, band: "percent" }))
      .toBe("Only 38% of 84 others got the same top pick.")
    expect(revealHeadline({ yourPublicPick: "Harbor", sameTopPickCount: 40, otherCount: 84, band: "percent" }))
      .toBe("About half of 84 others got the same top pick (48%).")
    expect(revealHeadline({ yourPublicPick: "Harbor", sameTopPickCount: 41, otherCount: 84, band: "percent" }))
      .toBe("About half of 84 others got the same top pick (49%).")
    expect(revealHeadline({ yourPublicPick: "Harbor", sameTopPickCount: 43, otherCount: 84, band: "percent" }))
      .toBe("About half of 84 others got the same top pick (51%).")
    expect(revealHeadline({ yourPublicPick: "Harbor", sameTopPickCount: 52, otherCount: 84, band: "percent" }))
      .toBe("Most of 84 others got the same top pick (62%).")
    expect(guessBand(0.39)).toBe("few")
    expect(guessBand(0.4)).toBe("half")
    expect(guessBand(0.6)).toBe("half")
    expect(guessBand(0.61)).toBe("most")
  })

  it("uses the same sentence for the card alt text", () => {
    const seed = exampleSeedRows()
    const mine = seed.find((row) => row.cityId === "1275339" && row.questionId === "example-oily-sunscreen" && row.labels?.brands.some((brand) => brand.topPick && brand.name === "Harbor"))!
    const comparison = compareAnswer(mine, seed)
    expect(cardAltText(mine, seed)).toBe(comparison.headline)
  })
})

describe("B6: no recommendation and no top pick have their own sentences", () => {
  it("does not reuse the no-top-pick sentence when nothing was recommended", () => {
    expect(revealHeadline({
      yourPublicPick: null,
      sameTopPickCount: 10,
      otherCount: 84,
      band: "percent",
      recommendedNone: true,
    })).toBe("12% of 84 others got no recommendation either.")
    expect(revealHeadline({
      yourPublicPick: null,
      sameTopPickCount: 10,
      otherCount: 84,
      band: "percent",
      recommendedNone: false,
    })).toBe("12% of 84 others got no clear top pick either.")
  })
})

describe("B8: duplicate check does not load private answer text", () => {
  it("holds a duplicate without calling store.list", async () => {
    const firstText = "For university notes I would buy a Nimbus laptop with a quiet keyboard and long battery life."
    const store = memoryStore([])
    let listCalls = 0
    const wrapped = {
      ...store,
      async list(evidenceType: "example" | "volunteer" | "api") {
        listCalls += 1
        return store.list(evidenceType)
      },
    }
    const first = await submitAnswer(wrapped, {
      questionId: "university-laptop",
      answerText: firstText,
      assistant: "chatgpt",
      cityId: "1275339",
      recommended: ["Nimbus"],
      topPick: "Nimbus",
      ...consent,
    })
    expect(first.ok).toBe(true)
    listCalls = 0
    const second = await submitAnswer(wrapped, {
      questionId: "university-laptop",
      answerText: firstText,
      assistant: "claude",
      cityId: "1275339",
      recommended: ["Nimbus"],
      topPick: "Nimbus",
      ...consent,
    })
    expect(second.ok).toBe(true)
    if (!second.ok) return
    expect(second.held).toBe(true)
    expect(listCalls).toBe(0)
  })
})

describe("stack card", () => {
  it("draws each block to its real share of the others", () => {
    const seed = exampleSeedRows()
    const mine = seed.find((row) => row.cityId === "1275339" && row.questionId === "example-oily-sunscreen" && row.labels?.brands.some((brand) => brand.topPick && brand.name === "Harbor"))!
    const comparison = compareAnswer(mine, seed)
    const blocks = stackBlocks(mine, seed, "portrait")
    const total = blocks.reduce((sum, block) => sum + block.count, 0)
    expect(total).toBe(comparison.group.answerCount)
    for (const block of blocks) {
      expect(block.share).toBeCloseTo(block.count / comparison.group.answerCount, 5)
      expect(block.height / blocks.reduce((sum, item) => sum + item.height, 0)).toBeCloseTo(block.share, 5)
    }
    const mineBlock = blocks.find((block) => block.mine)
    expect(mineBlock?.name).toBe("Harbor")
  })

  it("compares no top pick and recommended none, and keeps awaiting review without a number", () => {
    const seed = exampleSeedRows()
    const base = seed.find((row) => row.cityId === "1275339" && row.questionId === "example-oily-sunscreen")!
    const none = { ...base, id: "none", labels: { ...base.labels!, brands: [] } }
    const noPick = { ...base, id: "nopick", labels: { ...base.labels!, brands: base.labels!.brands.map((brand) => ({ ...brand, topPick: false })) } }
    const unlisted = {
      ...base,
      id: "unlisted",
      labels: {
        ...base.labels!,
        brands: [{ id: null, name: "Zephyr Sun Milk", known: false, recommended: "yes" as const, topPick: true }],
      },
    }
    const earlyPool = seed.filter((row) => row.questionId === "university-laptop")
    const early = volunteer({
      id: "early",
      questionId: "university-laptop",
      questionText: "Which laptop should I buy for university note-taking?",
      evidenceType: "volunteer",
      cityId: "2950159",
      cityName: "Berlin",
      countryCode: "DE",
      countryName: "Germany",
      labels: {
        labelsVersion: SUBMITTER_LABELS_VERSION,
        labelledBy: "submitter",
        brands: [{ id: "nimbus", name: "Nimbus", known: true, recommended: "yes", topPick: true }],
      },
    })
    expect(cardSvg(none, seed, "portrait")).toContain("recommend any")
    expect(cardSvg(none, seed, "portrait")).toContain("brand")
    expect(cardSvg(none, seed, "portrait")).toContain("got no recommendation either")
    expect(cardSvg(none, seed, "portrait")).toContain("my result")
    expect(cardSvg(none, seed, "landscape")).toContain("got no recommendation either")
    expect(cardSvg(noPick, seed, "portrait")).toContain("wouldn't pick one")
    expect(cardSvg(noPick, seed, "portrait")).toContain("got no clear top pick either")
    expect(cardSvg(noPick, seed, "portrait")).toContain("my result")
    expect(cardSvg(noPick, seed, "landscape")).toContain("got no clear top pick either")
    expect(cardSvg(unlisted, seed, "portrait")).toContain("picked a name we haven't")
    expect(cardSvg(unlisted, seed, "portrait")).toContain("reviewed yet")
    expect(cardSvg(unlisted, seed, "portrait")).not.toMatch(/font-size="300"[^>]*>\d+%/)
    expect(cardSvg(early, [early, ...earlyPool], "portrait")).toContain("Too few answers to compare yet")
    for (const svg of [cardSvg(none, seed, "portrait"), cardSvg(noPick, seed, "portrait"), cardSvg(unlisted, seed, "portrait"), cardSvg(early, [early], "portrait")]) {
      expect(svg).not.toMatch(/>None<|>Held<|>Early</)
    }
    expect(cardSvg(unlisted, seed, "portrait")).not.toContain("Zephyr Sun Milk")
    expect(OTHER_NAMES).toBe("Other names")
  })

  it("shows 0% and an outlined zero strip when nobody else got the same top pick", () => {
    const others = Array.from({ length: 40 }, (_, index) => volunteer({ id: `harbor-${index}` }))
    const mine = volunteer({
      id: "northstar-me",
      assistant: "claude",
      labels: {
        labelsVersion: SUBMITTER_LABELS_VERSION,
        labelledBy: "submitter",
        brands: [{ id: "northstar", name: "Northstar", known: true, recommended: "yes", topPick: true }],
      },
    })
    const svg = cardSvg(mine, [mine, ...others], "portrait")
    expect(svg).toContain("0%")
    expect(svg).toContain("Claude told me")
    expect(svg).toContain("Northstar")
    expect(svg).toContain("my pick")
    expect(svg).toContain("data-zero-strip=\"true\"")
    expect(svg).toMatch(/>0%</)
    expect(stackBlocks(mine, [mine, ...others], "portrait").some((block) => block.mine)).toBe(false)
    expect(stackBlocks(mine, [mine, ...others], "portrait").reduce((sum, block) => sum + block.count, 0)).toBe(40)
  })

  it("keeps a count of 0 on the nobody-matched strip under 30 others", () => {
    const others = Array.from({ length: 17 }, (_, index) => volunteer({ id: `harbor-count-${index}` }))
    const mine = volunteer({
      id: "northstar-count",
      assistant: "claude",
      labels: {
        labelsVersion: SUBMITTER_LABELS_VERSION,
        labelledBy: "submitter",
        brands: [{ id: "northstar", name: "Northstar", known: true, recommended: "yes", topPick: true }],
      },
    })
    const svg = cardSvg(mine, [mine, ...others], "portrait")
    expect(svg).toContain("data-zero-strip=\"true\"")
    expect(svg).toMatch(/>0</)
    expect(svg).not.toMatch(/>0%</)
  })

  it("groups leftover reviewed brands as Everything else and keeps special groups separate", () => {
    const rows = [
      ...Array.from({ length: 12 }, (_, index) => volunteer({ id: `h-${index}`, labels: { labelsVersion: SUBMITTER_LABELS_VERSION, labelledBy: "submitter", brands: [{ id: "harbor", name: "Harbor", known: true, recommended: "yes", topPick: true }] } })),
      ...Array.from({ length: 8 }, (_, index) => volunteer({ id: `l-${index}`, labels: { labelsVersion: SUBMITTER_LABELS_VERSION, labelledBy: "submitter", brands: [{ id: "lumen", name: "Lumen", known: true, recommended: "yes", topPick: true }] } })),
      ...Array.from({ length: 6 }, (_, index) => volunteer({ id: `n-${index}`, labels: { labelsVersion: SUBMITTER_LABELS_VERSION, labelledBy: "submitter", brands: [{ id: "northstar", name: "Northstar", known: true, recommended: "yes", topPick: true }] } })),
      ...Array.from({ length: 4 }, (_, index) => volunteer({ id: `c-${index}`, labels: { labelsVersion: SUBMITTER_LABELS_VERSION, labelledBy: "submitter", brands: [{ id: "cedar", name: "Cedar", known: true, recommended: "yes", topPick: true }] } })),
      ...Array.from({ length: 3 }, (_, index) => volunteer({ id: `v-${index}`, labels: { labelsVersion: SUBMITTER_LABELS_VERSION, labelledBy: "submitter", brands: [{ id: "vale", name: "Vale", known: true, recommended: "yes", topPick: true }] } })),
      volunteer({ id: "u-1", labels: { labelsVersion: SUBMITTER_LABELS_VERSION, labelledBy: "submitter", brands: [{ id: null, name: "Zephyr", known: false, recommended: "yes", topPick: true }] } }),
      volunteer({ id: "np-1", labels: { labelsVersion: SUBMITTER_LABELS_VERSION, labelledBy: "submitter", brands: [{ id: "harbor", name: "Harbor", known: true, recommended: "yes", topPick: false }] } }),
      volunteer({ id: "nr-1", labels: { labelsVersion: SUBMITTER_LABELS_VERSION, labelledBy: "submitter", brands: [] } }),
    ]
    const mine = volunteer({
      id: "vale-me",
      labels: { labelsVersion: SUBMITTER_LABELS_VERSION, labelledBy: "submitter", brands: [{ id: "vale", name: "Vale", known: true, recommended: "yes", topPick: true }] },
    })
    const blocks = stackBlocks(mine, [mine, ...rows], "portrait")
    const names = blocks.map((block) => block.name)
    expect(names).toContain("Vale")
    expect(names).toContain("Everything else")
    expect(names).toContain("Other names")
    expect(names).toContain("No top pick")
    expect(names).toContain("Didn't recommend any")
    expect(names).not.toContain("Other picks")
    expect(blocks.find((block) => block.name === "Vale")?.mine).toBe(true)
    expect(blocks.reduce((sum, block) => sum + block.count, 0)).toBe(rows.length)
    expect(cardSvg(mine, [mine, ...rows], "portrait")).toContain("my pick")
  })

  it("fits 100% and 4 of 17 as the large number", () => {
    const others = Array.from({ length: 40 }, (_, index) => volunteer({ id: `all-${index}` }))
    const mine = volunteer({ id: "all-me" })
    const hundredPortrait = cardSvg(mine, [mine, ...others], "portrait")
    const hundredLandscape = cardSvg(mine, [mine, ...others], "landscape")
    expect(hundredPortrait).toContain("100%")
    expect(hundredLandscape).toContain("100%")
    expect(hundredPortrait).toMatch(/font-size="(1[2-9]\d|[2-9]\d\d)"[^>]*>100%</)
    expect(hundredLandscape).toMatch(/font-size="(7[2-9]|[89]\d|1\d\d)"[^>]*>100%</)
    const seed = exampleSeedRows()
    const delhi = seed.find((row) => row.cityId === "1273294" && row.questionId === "example-oily-sunscreen" && row.labels?.brands.some((brand) => brand.topPick && brand.name === "Harbor"))!
    const countsPortrait = cardSvg(delhi, seed, "portrait")
    const countsLandscape = cardSvg(delhi, seed, "landscape")
    expect(countsPortrait).toMatch(/\d+ of 17/)
    expect(countsLandscape).toMatch(/\d+ of 17/)
    expect(countsPortrait).toMatch(/font-size="(1[2-9]\d|[2-9]\d\d)"[^>]*>\d+ of 17</)
    expect(countsLandscape).toMatch(/font-size="(7[2-9]|[89]\d|1\d\d)"[^>]*>\d+ of 17</)
  })

  it("keeps a two-line question and a 30-character brand readable for match, mismatch and nobody matched", () => {
    const brand = "Harbor Matte Gel SPF Fifty Ext"
    expect(brand.length).toBeGreaterThanOrEqual(30)
    const question = "Which sunscreen should I buy for oily skin?"
    const others = Array.from({ length: 36 }, (_, index) => volunteer({
      id: `q-${index}`,
      questionText: question,
      labels: { labelsVersion: SUBMITTER_LABELS_VERSION, labelledBy: "submitter", brands: [{ id: null, name: index < 20 ? brand : "Lumen", known: true, recommended: "yes", topPick: true }] },
    }))
    const match = volunteer({ id: "q-match", questionText: question, labels: { labelsVersion: SUBMITTER_LABELS_VERSION, labelledBy: "submitter", brands: [{ id: null, name: brand, known: true, recommended: "yes", topPick: true }] } })
    const mismatch = volunteer({ id: "q-mis", questionText: question, assistant: "claude", labels: { labelsVersion: SUBMITTER_LABELS_VERSION, labelledBy: "submitter", brands: [{ id: "lumen", name: "Lumen", known: true, recommended: "yes", topPick: true }] } })
    const nobody = volunteer({ id: "q-none", questionText: question, assistant: "gemini", labels: { labelsVersion: SUBMITTER_LABELS_VERSION, labelledBy: "submitter", brands: [{ id: "northstar", name: "Northstar", known: true, recommended: "yes", topPick: true }] } })
    for (const row of [match, mismatch, nobody]) {
      for (const size of ["portrait", "landscape"] as const) {
        const svg = cardSvg(row, [row, ...others], size)
        expect(svg).toContain("Which sunscreen should")
        expect(svg).toContain(brand.slice(0, 12))
        expect(svg).toContain("What did yours say?")
      }
    }
  })

  it("keeps the longest question, a 40-character brand and Devanagari on the card", () => {
    const cities = loadCitiesFile().cities
    const longestCity = [...cities].sort((a, b) => b.name.length - a.name.length)[0]!
    const longest = allQuestions()
      .map((question) => renderQuestionText(question, longestCity.name))
      .sort((a, b) => b.length - a.length)[0]!
    const seed = exampleSeedRows()
    const mine = seed.find((row) => row.cityId === "1275339" && row.questionId === "example-oily-sunscreen")!
    const longQuestion = { ...mine, id: "long-q", questionText: longest }
    const longBrand = "Harbor Matte Gel SPF Fifty Extra Long Na"
    expect(longBrand).toHaveLength(40)
    const branded = {
      ...mine,
      id: "long-brand",
      labels: {
        ...mine.labels!,
        brands: [{ id: null, name: longBrand, known: true, recommended: "yes" as const, topPick: true }],
      },
    }
    const hindi = { ...mine, id: "hindi", questionText: "तैलीय त्वचा के लिए कौन सा सनस्क्रीन खरीदना चाहिए?" }
    for (const row of [longQuestion, branded, hindi]) {
      const svg = cardSvg(row, seed, "portrait")
      expect(svg).toContain("What did yours say?")
      expect(svg.replace('xmlns="http://www.w3.org/2000/svg"', "")).not.toMatch(/answerledger\.(com|app)/i)
    }
    expect(cardSvg(longQuestion, seed, "portrait")).toContain(longest.slice(0, 18))
    expect(cardSvg(branded, seed, "portrait")).toContain("Harbor Matte Gel")
    expect(cardSvg(hindi, seed, "portrait")).toContain("तैलीय")
  })
})

describe("under 30 wording and assistant split", () => {
  it("shows the count only under 30, without only, about half or most", () => {
    const headline = revealHeadline({ yourPublicPick: "Harbor", sameTopPickCount: 4, otherCount: 17, band: "counts" })
    expect(headline).toBe("4 of 17 others picked Harbor as the top pick.")
    expect(headline).not.toMatch(/only|about half|most/i)
    const seed = exampleSeedRows()
    const delhi = seed.find((row) => row.cityId === "1273294" && row.questionId === "example-oily-sunscreen" && row.labels?.brands.some((brand) => brand.topPick && brand.name === "Harbor"))!
    expect(compareAnswer(delhi, seed).headline).not.toMatch(/only|about half|most/i)
    expect(cardAltText(delhi, seed)).not.toMatch(/only|about half|most/i)
    expect(cardSvg(delhi, seed, "portrait")).toContain("4 of 17")
    expect(cardSvg(delhi, seed, "portrait")).not.toMatch(/only|about half|most/i)
  })

  it("writes assistant splits as counts under 30 and percentages with totals at 30 or more", () => {
    expect(assistantSplitLine({
      assistant: "gemini",
      answerCount: 28,
      band: "counts",
      leadingTopPick: "Harbor",
      topPicks: [{ name: "Harbor", count: 17 }],
    })).toBe("Gemini: 17 of 28 picked Harbor")
    expect(assistantSplitLine({
      assistant: "chatgpt",
      answerCount: 49,
      band: "percent",
      leadingTopPick: "Harbor",
      topPicks: [{ name: "Harbor", count: 37 }],
    })).toBe("ChatGPT: 76% of 49 picked Harbor")
  })

  it("paints the matching outcome orange and labels it my result when others share it", () => {
    const harbor = Array.from({ length: 30 }, (_, index) => volunteer({ id: `h-${index}` }))
    const noPickOthers = Array.from({ length: 8 }, (_, index) => volunteer({
      id: `np-${index}`,
      labels: { labelsVersion: SUBMITTER_LABELS_VERSION, labelledBy: "submitter", brands: [{ id: "harbor", name: "Harbor", known: true, recommended: "yes", topPick: false }] },
    }))
    const noneOthers = Array.from({ length: 6 }, (_, index) => volunteer({
      id: `nr-${index}`,
      labels: { labelsVersion: SUBMITTER_LABELS_VERSION, labelledBy: "submitter", brands: [] },
    }))
    const pool = [...harbor, ...noPickOthers, ...noneOthers]
    const noPick = volunteer({
      id: "nopick-me",
      labels: { labelsVersion: SUBMITTER_LABELS_VERSION, labelledBy: "submitter", brands: [{ id: "harbor", name: "Harbor", known: true, recommended: "yes", topPick: false }] },
    })
    const none = volunteer({
      id: "none-me",
      labels: { labelsVersion: SUBMITTER_LABELS_VERSION, labelledBy: "submitter", brands: [] },
    })
    expect(compareAnswer(noPick, [noPick, ...pool]).sameTopPickCount).toBe(8)
    expect(compareAnswer(none, [none, ...pool]).sameTopPickCount).toBe(6)
    expect(compareAnswer(noPick, [noPick, ...pool]).headline).toBe("18% of 44 others got no clear top pick either.")
    expect(compareAnswer(none, [none, ...pool]).headline).toBe("14% of 44 others got no recommendation either.")
    expect(stackBlocks(noPick, [noPick, ...pool], "portrait").find((block) => block.mine)?.name).toBe("No top pick")
    expect(stackBlocks(none, [none, ...pool], "portrait").find((block) => block.mine)?.name).toBe("Didn't recommend any")
    for (const size of ["portrait", "landscape"] as const) {
      expect(cardSvg(noPick, [noPick, ...pool], size)).toContain("No top pick · my result")
      expect(cardSvg(none, [none, ...pool], size)).toContain("Didn't recommend any · my result")
      expect(cardSvg(noPick, [noPick, ...pool], size)).not.toContain("data-zero-strip")
      expect(cardSvg(none, [none, ...pool], size)).not.toContain("data-zero-strip")
    }
  })
})
