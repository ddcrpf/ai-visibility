import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { brandsForQuestion, loadCitiesFile, questionById } from "@/server/commons/catalog"
import { cardAltText, cardSvg, stackBlocks } from "@/server/commons/cards"
import { assistantSplitLine, compareAnswer, revealHeadline } from "@/server/commons/compare"
import { NOTICE_VERSION } from "@/server/commons/notice"
import { looksLikePhone, nameAppearsIn } from "@/server/commons/privacy"
import { exampleSeedRows } from "@/server/commons/seed"
import { memoryStore } from "@/server/commons/store"
import { submitAnswer } from "@/server/commons/submit"
import { suggestBrands } from "@/server/commons/brands"
import { HEADLINE_RULE, SCHEMA_VERSION, SUBMITTER_LABELS_VERSION, type StoredAnswer } from "@/server/commons/types"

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

function labelsIn(svg: string): { text: string; y: number; size: number }[] {
  return [...svg.matchAll(/<text x="[^"]+" y="([^"]+)" font-size="([^"]+)"[^>]*>([^<]*)<\/text>/g)].map((match) => ({
    y: Number(match[1]),
    size: Number(match[2]),
    text: match[3] ?? "",
  }))
}

describe("A1: stack labels sit in the middle of their blocks", () => {
  it("centres each inside label with a margin, in portrait and landscape", () => {
    const seed = exampleSeedRows()
    const mine = seed.find((row) => row.cityId === "1275339" && row.questionId === "example-oily-sunscreen" && row.labels?.brands.some((brand) => brand.topPick && brand.name === "Harbor"))!
    for (const size of ["portrait", "landscape"] as const) {
      const svg = cardSvg(mine, seed, size)
      const blocks = stackBlocks(mine, seed, size)
      const texts = labelsIn(svg)
      for (const block of blocks) {
        const label = texts.find((item) => item.text === block.name || item.text.startsWith(`${block.name} ·`))
        if (!label) continue
        const top = label.y - label.size * 0.8
        const bottom = label.y + label.size * 0.2
        expect(top, `${size} ${block.name} top`).toBeGreaterThanOrEqual(block.y + 4)
        expect(bottom, `${size} ${block.name} bottom`).toBeLessThanOrEqual(block.y + block.height - 4)
        const blockMid = block.y + block.height / 2
        const labelMid = (top + bottom) / 2
        expect(Math.abs(labelMid - blockMid), `${size} ${block.name} centre`).toBeLessThan(label.size * 0.35)
      }
      const northstar = blocks.find((block) => block.name === "Northstar")
      if (northstar && size === "landscape") {
        const label = texts.find((item) => item.text.startsWith("Northstar"))
        expect(label).toBeTruthy()
        expect(label!.y).toBeLessThan(630 - 8)
      }
    }
  })

  it("keeps a beside-the-stack label clear of the call to action", () => {
    const others = Array.from({ length: 250 }, (_, index) => volunteer({
      id: `thin-${index}`,
      labels: {
        labelsVersion: SUBMITTER_LABELS_VERSION,
        labelledBy: "submitter",
        brands: [{ id: index === 0 ? "harbor" : "lumen", name: index === 0 ? "Harbor" : "Lumen", known: true, recommended: "yes", topPick: true }],
      },
    }))
    const mine = volunteer({ id: "thin-me" })
    for (const size of ["portrait", "landscape"] as const) {
      const svg = cardSvg(mine, [mine, ...others], size)
      const label = labelsIn(svg).find((item) => item.text.includes("Harbor") && item.text.includes("my pick"))
      const cta = labelsIn(svg).find((item) => item.text === "What did yours say?")
      expect(label).toBeTruthy()
      expect(cta).toBeTruthy()
      if (size === "portrait") expect(label!.y + 4).toBeLessThan(cta!.y - 8)
      else expect(label!.y).toBeLessThan(630 - 8)
    }
  })
})

describe("A2: brand suggestions from realistic answers", () => {
  const brands = () => brandsForQuestion("example-oily-sunscreen")

  it("does not match known brands inside longer words", () => {
    expect(suggestBrands("**Lumenous finish**", brands()).map((item) => item.name)).not.toContain("Lumen")
    expect(suggestBrands("**Harboring Oil**", brands()).map((item) => item.name)).not.toContain("Harbor")
    expect(nameAppearsIn("A lumenous finish for oily skin", "Lumen")).toBe(false)
    expect(nameAppearsIn("Harboring Oil is heavy", "Harbor")).toBe(false)
    expect(nameAppearsIn("Harbor Gel is light", "Harbor")).toBe(true)
  })

  it("suggests the missed realistic names and drops headings", () => {
    const answer = [
      "mCaffeine Sun Gel is light on oily skin.",
      "1. Zephyr Sun Milk - light",
      "2. The Derma Co 1% Hyaluronic Sunscreen: good value",
      "* Dot & Key Watermelon – fun",
      "• Re'equil Ultra Matte",
      "| Name | Note |",
      "| --- | --- |",
      "| Lotus Safe Sun | fine |",
      "**ज़ेफिर सन मिल्क**",
      "**Texture:**",
      "Step 1",
      "Quick Verdict",
      "Final Tip",
    ].join("\n")
    const names = suggestBrands(answer, brands()).map((item) => item.name)
    expect(names).toEqual(expect.arrayContaining([
      "mCaffeine Sun Gel",
      "Zephyr Sun Milk",
      "The Derma Co 1% Hyaluronic Sunscreen",
      "Dot & Key Watermelon",
      "Re'equil Ultra Matte",
      "Lotus Safe Sun",
      "ज़ेफिर सन मिल्क",
    ]))
    for (const bad of ["Texture:", "Texture", "Step 1", "Quick Verdict", "Final Tip", "Lumen", "Harbor"]) {
      expect(names).not.toContain(bad)
    }
  })
})

describe("A3: Indian landlines written with a hyphen", () => {
  it("catches 080-23456789 and 022-23456789, and still lets prices, sizes, dates and product links through", () => {
    expect(looksLikePhone("Call 080-23456789")).toBe(true)
    expect(looksLikePhone("Call 022-23456789")).toBe(true)
    for (const text of ["₹499 - ₹1,299", "50 ml", "2024-2025", "https://shop.example/sunscreen-spf-50", "Rated 4.5/5"]) {
      expect(looksLikePhone(text), text).toBe(false)
    }
  })
})

describe("A4: city names", () => {
  it("drops the GeoNames duplicate and rejects names with a URL or DUPLICATE OF", () => {
    const cities = loadCitiesFile().cities
    expect(cities.some((city) => city.name.includes("DUPLICATE OF") || /https?:\/\//i.test(city.name))).toBe(false)
    const longest = [...cities].sort((a, b) => b.name.length - a.name.length)[0]!
    expect(longest.name).toBe("Karachi University Employees Co-operative Housing Society")
    const script = readFileSync(join(process.cwd(), "scripts/build-commons-cities.ts"), "utf8")
    expect(script).toContain("usableCityName")
  })
})

describe("A5: shares that round to 0 or 100", () => {
  it("says less than 1% and more than 99% instead of 0% and 100%", () => {
    expect(revealHeadline({ yourPublicPick: "Harbor", sameTopPickCount: 1, otherCount: 250, band: "percent" }))
      .toBe("Only less than 1% of 250 others got the same top pick.")
    expect(revealHeadline({ yourPublicPick: "Harbor", sameTopPickCount: 1, otherCount: 250, band: "percent" }))
      .not.toContain("Only 0%")
    const others = Array.from({ length: 250 }, (_, index) => volunteer({
      id: `other-${index}`,
      labels: {
        labelsVersion: SUBMITTER_LABELS_VERSION,
        labelledBy: "submitter",
        brands: [{ id: index === 0 ? "harbor" : "lumen", name: index === 0 ? "Harbor" : "Lumen", known: true, recommended: "yes", topPick: true }],
      },
    }))
    const mine = volunteer({ id: "me" })
    expect(compareAnswer(mine, [mine, ...others]).headline).toContain("less than 1%")
    expect(cardAltText(mine, [mine, ...others])).toContain("less than 1%")
    expect(cardSvg(mine, [mine, ...others], "portrait")).toContain("&lt;1%")
    expect(cardSvg(mine, [mine, ...others], "portrait")).not.toMatch(/>0%</)
    const almost = Array.from({ length: 300 }, (_, index) => volunteer({
      id: `almost-${index}`,
      labels: {
        labelsVersion: SUBMITTER_LABELS_VERSION,
        labelledBy: "submitter",
        brands: [{ id: index === 0 ? "lumen" : "harbor", name: index === 0 ? "Lumen" : "Harbor", known: true, recommended: "yes", topPick: true }],
      },
    }))
    const nearly = volunteer({ id: "nearly-me" })
    expect(compareAnswer(nearly, [nearly, ...almost]).headline).toMatch(/more than 99%/i)
    expect(cardSvg(nearly, [nearly, ...almost], "portrait")).toContain("&gt;99%")
    expect(revealHeadline({ yourPublicPick: "Harbor", sameTopPickCount: 299, otherCount: 300, band: "percent" }))
      .toContain("More than 99%")
  })
})

describe("A6: ties and a special group in the lead", () => {
  it("says two brands tied and does not name a reviewed brand when a special group leads", () => {
    const harbor = Array.from({ length: 10 }, (_, index) => volunteer({ id: `h-${index}` }))
    const lumen = Array.from({ length: 10 }, (_, index) => volunteer({
      id: `l-${index}`,
      labels: { labelsVersion: SUBMITTER_LABELS_VERSION, labelledBy: "submitter", brands: [{ id: "lumen", name: "Lumen", known: true, recommended: "yes", topPick: true }] },
    }))
    const mine = volunteer({ id: "tie-me" })
    const tied = compareAnswer(mine, [mine, ...harbor, ...lumen])
    expect(tied.group.leadingTopPick).toBeNull()
    expect(`${tied.headline} ${tied.fallbackNote}`).toMatch(/Harbor and Lumen tied/)
    expect(assistantSplitLine(tied.group.assistantSplit[0]!)).toMatch(/tied|Harbor and Lumen|not enough/)

    const noPick = Array.from({ length: 12 }, (_, index) => volunteer({
      id: `np-${index}`,
      labels: { labelsVersion: SUBMITTER_LABELS_VERSION, labelledBy: "submitter", brands: [{ id: "harbor", name: "Harbor", known: true, recommended: "yes", topPick: false }] },
    }))
    const fewHarbor = Array.from({ length: 8 }, (_, index) => volunteer({ id: `fh-${index}` }))
    const special = compareAnswer(mine, [mine, ...noPick, ...fewHarbor])
    expect(special.group.leadingTopPick).not.toBe("Harbor")
    const line = assistantSplitLine(special.group.assistantSplit.find((item) => item.answerCount >= 10) ?? {
      assistant: "chatgpt",
      answerCount: 20,
      band: "counts",
      leadingTopPick: special.group.leadingTopPick,
      topPicks: special.group.topPicks,
    })
    expect(line).toMatch(/No top pick/)
    expect(line).not.toMatch(/picked Harbor$/)
  })
})

describe("A7: sample-answer duplicate skip is example-only", () => {
  it("holds a copied sample on a real question and still allows the sample on an example question", async () => {
    const sample = JSON.parse(readFileSync(join(process.cwd(), "data/commons/sample-answers.json"), "utf8")) as Record<string, string>
    const exampleSample = sample["example-oily-sunscreen"]!
    const laptopSample = "I would buy the Nimbus Air laptop for university note-taking because the keyboard and battery last through class."
    expect(questionById("university-laptop")?.example).toBe(false)

    const exampleStore = memoryStore()
    const firstExample = await submitAnswer(exampleStore, {
      questionId: "example-oily-sunscreen",
      answerText: exampleSample,
      assistant: "chatgpt",
      cityId: "1275339",
      recommended: ["Harbor", "Lumen"],
      topPick: "Harbor",
      ...consent,
    })
    const secondExample = await submitAnswer(exampleStore, {
      questionId: "example-oily-sunscreen",
      answerText: exampleSample,
      assistant: "claude",
      cityId: "1275339",
      recommended: ["Harbor", "Lumen"],
      topPick: "Harbor",
      ...consent,
    })
    expect(firstExample.ok && firstExample.held).toBe(false)
    expect(secondExample.ok && secondExample.held).toBe(false)

    const realStore = memoryStore()
    const firstReal = await submitAnswer(realStore, {
      questionId: "university-laptop",
      answerText: laptopSample,
      assistant: "chatgpt",
      cityId: "1275339",
      recommended: ["Nimbus"],
      topPick: "Nimbus",
      ...consent,
    })
    const secondReal = await submitAnswer(realStore, {
      questionId: "university-laptop",
      answerText: laptopSample,
      assistant: "claude",
      cityId: "1275339",
      recommended: ["Nimbus"],
      topPick: "Nimbus",
      ...consent,
    })
    expect(firstReal.ok && firstReal.held).toBe(false)
    expect(secondReal.ok && secondReal.held).toBe(true)

    const moderation = readFileSync(join(process.cwd(), "src/server/commons/moderation.ts"), "utf8")
    expect(moderation).toMatch(/question\.example/)
  })
})
