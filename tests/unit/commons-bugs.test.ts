import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

import { compareAnswer } from "@/server/commons/compare"
import { NOTICE_VERSION } from "@/server/commons/notice"
import { findPersonalDetails, looksLikePhone } from "@/server/commons/privacy"
import { clientIp } from "@/server/commons/submit"
import { LIMITS, resetRateLimitForTests, takeSearch, takeSubmit } from "@/server/commons/rate-limit"
import { exampleSeedRows } from "@/server/commons/seed"
import { memoryStore } from "@/server/commons/store"
import { submitAnswer } from "@/server/commons/submit"
import { resetApprovedBrandsForTests } from "@/server/commons/approved-brands"
import { assistantSplitLine, revealHeadline } from "@/server/commons/compare"
import { approveBrandName, rejectBrandName } from "@/server/commons/review"
import { handleCommonsSubmit, handleCommonsSuggest } from "@/server/commons/submit-handler"
import { cardSvg } from "@/server/commons/cards"
import { HALF_HIGH, HALF_LOW, isMajorityPick, isMinorityPick } from "@/server/commons/thresholds"
import { assertLocalDatabaseUrl } from "@/server/commons/local-db"
import { commonsEnabled } from "@/server/commons/flag"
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
    evidenceType: "volunteer",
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

describe("bug 1: popular brands are not held as spam", () => {
  it("counts a fifth Harbor top pick in the same city", async () => {
    const existing = Array.from({ length: 6 }, (_, index) => volunteer({
      id: `harbor-${index}`,
      answerText: `Harbor Gel is a light sunscreen for oily skin, answer number ${index} with enough words.`,
    }))
    const store = memoryStore(existing)
    const result = await submitAnswer(store, {
      questionId: "university-laptop",
      answerText: "For university note-taking I would buy a Nimbus laptop with a quiet keyboard and long battery.",
      assistant: "chatgpt",
      cityId: "1275339",
      recommended: ["Nimbus"],
      topPick: "Nimbus",
      ...consent,
    })
    expect(result.ok && !result.held).toBe(true)

    const sunscreen = await submitAnswer(memoryStore(existing.map((row) => ({ ...row, evidenceType: "example" as const, questionId: "example-oily-sunscreen" }))), {
      questionId: "example-oily-sunscreen",
      answerText: "Harbor Gel is still the sunscreen I would buy for oily skin because it feels light all day.",
      assistant: "chatgpt",
      cityId: "1275339",
      recommended: ["Harbor"],
      topPick: "Harbor",
      ...consent,
    })
    expect(sunscreen.ok).toBe(true)
    if (!sunscreen.ok) return
    expect(sunscreen.held).toBe(false)
    expect(sunscreen.comparison).toBeTruthy()
  })
})

describe("bug 2: cited answers with links are accepted", () => {
  it("counts an answer that includes a source link", async () => {
    const store = memoryStore([])
    const result = await submitAnswer(store, {
      questionId: "university-laptop",
      answerText: "For university notes I would buy a Nimbus laptop. Source: https://example.com/nimbus-review",
      assistant: "gemini",
      cityId: "2950159",
      recommended: ["Nimbus"],
      topPick: "Nimbus",
      ...consent,
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.held).toBe(false)
    expect(result.comparison).toBeTruthy()
  })
})

describe("bug 3: prices and years are not phone numbers", () => {
  it("ignores prices, years, sizes and numbered lists, and still catches phone formats", () => {
    for (const text of ["499 - 1299", "1200 1500 2000", "2024-2025", "13.3 (2024) 16", "1. 30 2. 50 3. 60"]) {
      expect(looksLikePhone(text), text).toBe(false)
    }
    expect(looksLikePhone("Call +91 98765 43210")).toBe(true)
    expect(looksLikePhone("Phone: (022) 5555-0142")).toBe(true)
    expect(looksLikePhone("Reach me on 9876543210")).toBe(true)
  })
})

describe("bug 4: personal details are refused before save", () => {
  it("does not store an email and reports the match", async () => {
    const store = memoryStore([])
    const result = await submitAnswer(store, {
      questionId: "university-laptop",
      answerText: "For university notes buy a Nimbus laptop and email me at student@example.com for the receipt.",
      assistant: "claude",
      cityId: "4671654",
      recommended: ["Nimbus"],
      topPick: "Nimbus",
      ...consent,
    })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error).not.toMatch(/student@example.com/)
    expect(result.error).toMatch(/personal details/)
    expect(await store.list("volunteer")).toHaveLength(0)
  })

  it("lets a false number match through when the person confirms it is not a phone", async () => {
    const store = memoryStore([])
    const result = await submitAnswer(store, {
      questionId: "university-laptop",
      answerText: "For university notes buy a Nimbus laptop. The campus desk code is 9876543210 on the poster.",
      assistant: "claude",
      cityId: "4671654",
      recommended: ["Nimbus"],
      topPick: "Nimbus",
      allowNumberLike: true,
      ...consent,
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.held).toBe(false)
  })
})

describe("bug 5: percentages follow the sample band", () => {
  it("does not put a percentage in JSON or the sentence below 30 other answers", () => {
    const rows = Array.from({ length: 12 }, (_, index) => volunteer({
      id: `cafe-${index}`,
      questionId: "example-cafe-in-city",
      questionKind: "city-named",
      questionText: "What is the best cafe in Mumbai for working in the afternoon?",
      answerText: "Kettle and Fig is a good cafe in Mumbai for working in the afternoon.",
      labels: {
        labelsVersion: SUBMITTER_LABELS_VERSION,
        labelledBy: "submitter",
        brands: [{ id: "kettle-fig", name: "Kettle and Fig", known: true, recommended: "yes", topPick: true }],
      },
      evidenceType: "example",
    }))
    const comparison = compareAnswer(rows[0]!, rows)
    expect(comparison.group.band).toBe("counts")
    expect(comparison.group.agreement).toBeNull()
    expect(comparison.sentence).not.toMatch(/%/)
    expect(comparison.sentence.match(/named that same top pick/g) ?? []).toHaveLength(0)
  })
})

describe("bug 6: confirmed names must appear in the pasted text", () => {
  it("refuses a top pick that is not in the answer", async () => {
    const store = memoryStore([])
    const result = await submitAnswer(store, {
      questionId: "example-oily-sunscreen",
      answerText: "For oily skin I would start with Harbor Gel. It is light and sits well under makeup all day.",
      assistant: "chatgpt",
      cityId: "1275339",
      recommended: ["Harbor", "Northstar"],
      topPick: "Northstar",
      ...consent,
    })
    expect(result.ok).toBe(false)
    expect(await store.list("example")).toHaveLength(0)
  })
})

describe("bug 7: unknown brands still count", () => {
  it("counts the answer, keeps the unlisted name private, and updates stored rows when the name is approved", async () => {
    const store = memoryStore([])
    const result = await submitAnswer(store, {
      questionId: "example-cafe-in-city",
      answerText: "In Mumbai, Lantern Court is the best cafe for working in the afternoon. It is quiet after lunch.",
      assistant: "chatgpt",
      cityId: "1275339",
      recommended: ["Lantern Court"],
      topPick: "Lantern Court",
      ...consent,
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.held).toBe(false)
    expect(result.comparison).toBeTruthy()
    const stored = await store.get(result.id)
    expect(stored?.labels?.brands[0]?.known).toBe(false)
    expect(JSON.stringify(result.comparison)).not.toContain("Lantern Court")

    await approveBrandName(store, "example-cafe-in-city", "Lantern Court")
    const updated = await store.get(result.id)
    expect(updated?.labels?.brands[0]?.known).toBe(true)
    expect(updated?.unknownBrandsPending).toBe(false)

    const rejected = await submitAnswer(store, {
      questionId: "example-cafe-in-city",
      answerText: "In Mumbai, Paper Kite is a fine cafe for working in the afternoon if you want a corner table.",
      assistant: "claude",
      cityId: "1275339",
      recommended: ["Paper Kite"],
      topPick: "Paper Kite",
      ...consent,
    })
    expect(rejected.ok && !rejected.held).toBe(true)
    if (!rejected.ok) return
    await rejectBrandName(store, "example-cafe-in-city", "Paper Kite")
    const afterReject = await store.get(rejected.id)
    expect(afterReject?.labels?.brands.some((brand) => brand.name === "Paper Kite" && brand.known)).toBe(false)
    resetApprovedBrandsForTests()
  })

  it("does not treat two unlisted names as a match until the name is approved", async () => {
    resetApprovedBrandsForTests()
    const store = memoryStore([])
    const first = await submitAnswer(store, {
      questionId: "example-cafe-in-city",
      answerText: "In Mumbai, Lantern Court is the best cafe for working in the afternoon. It is quiet after lunch.",
      assistant: "chatgpt",
      cityId: "1275339",
      recommended: ["Lantern Court"],
      topPick: "Lantern Court",
      ...consent,
    })
    const second = await submitAnswer(store, {
      questionId: "example-cafe-in-city",
      answerText: "In Mumbai I would also pick Lantern Court for afternoon work because the tables stay quiet.",
      assistant: "claude",
      cityId: "1275339",
      recommended: ["Lantern Court"],
      topPick: "Lantern Court",
      ...consent,
    })
    expect(first.ok && second.ok).toBe(true)
    if (!first.ok || !second.ok) return
    expect(first.comparison?.sameTopPickCount).toBe(0)
    expect(JSON.stringify(first.comparison)).not.toContain("Lantern Court")
    await approveBrandName(store, "example-cafe-in-city", "Lantern Court")
    const updated = await store.getPublic(second.id)
    const pool = await store.listPublic("example")
    const after = compareAnswer(updated!, pool)
    expect(after.yourPublicPick).toBe("Lantern Court")
    expect(after.sameTopPickCount).toBe(1)
    resetApprovedBrandsForTests()
  })
})

describe("bug 8: comparison excludes the person's own answer", () => {
  it("compares with the other answers and applies the sample limit to them", () => {
    const seed = exampleSeedRows()
    const mine = seed.find((row) => row.cityId === "1275339" && row.questionId === "example-oily-sunscreen")!
    const comparison = compareAnswer(mine, seed)
    expect(comparison.group.answerCount).toBe(83)
    expect(comparison.sentence).toMatch(/others/)
    expect(comparison.fallbackNote).toMatch(/other/)
  })
})

describe("bug 9: rate limits and forwarded IP", () => {
  it("allows more than 8 submissions and 120 searches in a short window", () => {
    resetRateLimitForTests()
    const now = new Date("2026-12-24T12:00:00Z")
    for (let i = 0; i < 20; i += 1) expect(takeSubmit("203.0.113.10", now)).toBe(true)
    for (let i = 0; i < 200; i += 1) expect(takeSearch("203.0.113.10", now)).toBe(true)
    expect(LIMITS.submitPerWindow).toBeGreaterThan(8)
    expect(LIMITS.searchPerWindow).toBeGreaterThan(120)
  })

  it("ignores x-forwarded-for unless a trusted proxy is configured", () => {
    const request = new Request("http://127.0.0.1/api/commons/submit", {
      headers: { "x-forwarded-for": "198.51.100.9", "x-real-ip": "203.0.113.4" },
    })
    const previous = process.env.APP_COMMONS_TRUST_PROXY
    delete process.env.APP_COMMONS_TRUST_PROXY
    expect(clientIp(request)).not.toBe("198.51.100.9")
    process.env.APP_COMMONS_TRUST_PROXY = "true"
    expect(clientIp(request)).toBe("198.51.100.9")
    if (previous === undefined) delete process.env.APP_COMMONS_TRUST_PROXY
    else process.env.APP_COMMONS_TRUST_PROXY = previous
  })
})

describe("bug 10: refuse a non-local database", () => {
  it("refuses a remote host unless explicitly allowed", () => {
    expect(() => assertLocalDatabaseUrl("postgresql://user:pass@db.example.com:5432/prod")).toThrow(/local/i)
    expect(() => assertLocalDatabaseUrl("postgresql://answerledger:answerledger@127.0.0.1:5432/answerledger")).not.toThrow()
  })

  it("keeps the e2e database URL separate from DATABASE_URL", () => {
    const config = readFileSync("playwright.config.ts", "utf8")
    expect(config).toContain("COMMONS_E2E_DATABASE_URL")
    expect(config).not.toMatch(/DATABASE_URL:\s*process\.env\.DATABASE_URL/)
  })
})

describe("bug 11: commons is off by default", () => {
  it("stays off unless APP_COMMONS is true", () => {
    const previous = process.env.APP_COMMONS
    delete process.env.APP_COMMONS
    expect(commonsEnabled()).toBe(false)
    process.env.APP_COMMONS = "true"
    expect(commonsEnabled()).toBe(true)
    if (previous === undefined) delete process.env.APP_COMMONS
    else process.env.APP_COMMONS = previous
  })
})

describe("bug 12: comparisons do not read answer text", () => {
  it("exposes a public list that omits answer text", async () => {
    const store = memoryStore([volunteer({ id: "one", answerText: "SECRET ANSWER TEXT Harbor sunscreen oily skin" })])
    expect(store.listPublic).toBeTypeOf("function")
    const rows = await store.listPublic!("volunteer")
    expect(JSON.stringify(rows)).not.toContain("SECRET ANSWER TEXT")
    expect(rows[0]).not.toHaveProperty("answerText")
  })
})

describe("privacy: refused personal details stay out of logs and responses", () => {
  it("does not log or return the email, even if submit throws later", async () => {
    const lines: string[] = []
    const originalError = console.error
    const originalLog = console.log
    const originalWarn = console.warn
    console.error = (...args: unknown[]) => { lines.push(args.map(String).join(" ")) }
    console.log = (...args: unknown[]) => { lines.push(args.map(String).join(" ")) }
    console.warn = (...args: unknown[]) => { lines.push(args.map(String).join(" ")) }
    const store = memoryStore([])
    const body = {
      questionId: "university-laptop",
      answerText: "For university notes buy a Nimbus laptop and email student@example.com about the receipt today.",
      assistant: "claude",
      cityId: "4671654",
      recommended: ["Nimbus"],
      topPick: "Nimbus",
      consentAccepted: true,
      ageConfirmed: true,
      consentNoticeVersion: NOTICE_VERSION,
    }
    const refused = await handleCommonsSubmit(store, body)
    const thrown = await handleCommonsSubmit(store, body, () => {
      throw new Error("unexpected failure while reading student@example.com")
    })
    const suggested = handleCommonsSuggest({
      questionId: "university-laptop",
      answerText: body.answerText,
    })
    const suggestThrown = handleCommonsSuggest({
      questionId: "university-laptop",
      answerText: body.answerText,
    }, () => {
      throw new Error("unexpected failure while reading student@example.com")
    })
    console.error = originalError
    console.log = originalLog
    console.warn = originalWarn
    expect(refused.status).toBe(400)
    expect(JSON.stringify(refused.body)).not.toContain("student@example.com")
    expect(thrown.status).toBe(500)
    expect(JSON.stringify(thrown.body)).not.toContain("student@example.com")
    expect(suggested.status).toBe(400)
    expect(JSON.stringify(suggested.body)).not.toContain("student@example.com")
    expect(suggestThrown.status).toBe(500)
    expect(JSON.stringify(suggestThrown.body)).not.toContain("student@example.com")
    expect(lines.join("\n")).not.toContain("student@example.com")
    expect(await store.list("volunteer")).toHaveLength(0)
  })
})

describe("share card", () => {
  it("keeps the question, pick line, large number and call to action, with no URL", () => {
    const seed = exampleSeedRows()
    const mine = seed.find((row) => row.cityId === "1275339" && row.questionId === "example-oily-sunscreen")!
    const svg = cardSvg(mine, seed, "portrait")
    expect(svg).toContain("Which sunscreen should I")
    expect(svg).toMatch(/told me /)
    expect(svg).toContain("What did yours say?")
    expect(svg).toContain("others")
    expect(svg).toContain("ChatGPT, Claude and Gemini")
    expect(svg.replace('xmlns="http://www.w3.org/2000/svg"', "")).not.toMatch(/https?:\/\//)
    expect(svg).not.toMatch(/answerledger\.(com|app)/i)
  })
})

describe("reveal wording and minority cutoff", () => {
  it("defines the minority cutoff in one place and keeps only for a minority pick", () => {
    expect(HALF_LOW).toBe(0.4)
    expect(HALF_HIGH).toBe(0.6)
    expect(isMinorityPick(14, 86)).toBe(true)
    expect(isMajorityPick(64, 92)).toBe(true)
    expect(isMinorityPick(46, 92)).toBe(false)
    expect(isMajorityPick(46, 92)).toBe(false)
    expect(revealHeadline({ yourPublicPick: "Harbor", sameTopPickCount: 14, otherCount: 86, band: "percent" }))
      .toBe("Only 16% of 86 others got the same top pick.")
    expect(revealHeadline({ yourPublicPick: "Harbor", sameTopPickCount: 59, otherCount: 92, band: "percent" }))
      .toBe("Most of 92 others got the same top pick (64%).")
    expect(revealHeadline({ yourPublicPick: "Harbor", sameTopPickCount: 46, otherCount: 92, band: "percent" }))
      .toBe("About half of 92 others got the same top pick (50%).")
    expect(revealHeadline({ yourPublicPick: "Harbor", sameTopPickCount: 3, otherCount: 21, band: "counts" }))
      .toBe("3 of 21 others picked Harbor as the top pick.")
    expect(revealHeadline({ yourPublicPick: "Harbor", sameTopPickCount: 3, otherCount: 21, band: "counts" }))
      .not.toMatch(/only|about half|most/i)
    expect(revealHeadline({ yourPublicPick: "Harbor", sameTopPickCount: 0, otherCount: 4, band: "hidden" }))
      .not.toMatch(/only/i)
  })

  it("applies sample limits to each assistant separately", () => {
    expect(assistantSplitLine({
      assistant: "chatgpt",
      answerCount: 8,
      band: "hidden",
      leadingTopPick: "Harbor",
      topPicks: [{ name: "Harbor", count: 8 }],
    })).toBe("ChatGPT: 8 others · not enough yet")
    expect(assistantSplitLine({
      assistant: "claude",
      answerCount: 12,
      band: "counts",
      leadingTopPick: "Harbor",
      topPicks: [{ name: "Harbor", count: 7 }],
    })).toBe("Claude: 7 of 12 picked Harbor")
    expect(assistantSplitLine({
      assistant: "chatgpt",
      answerCount: 49,
      band: "percent",
      leadingTopPick: "Harbor",
      topPicks: [{ name: "Harbor", count: 37 }],
    })).toBe("ChatGPT: 76% of 49 picked Harbor")
  })
})

describe("personal detail helper", () => {
  it("returns the matched email", () => {
    expect(findPersonalDetails("write to ada@example.com please").emails).toContain("ada@example.com")
  })
})
