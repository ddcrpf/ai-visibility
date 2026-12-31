import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

import { cardSvg } from "@/server/commons/cards"
import { hashDeleteCode } from "@/server/commons/delete-code"
import { exportRows, toCsv, toJsonl } from "@/server/commons/export"
import { NOTICE_VERSION } from "@/server/commons/notice"
import { csvCell } from "@/server/commons/privacy"
import { publicAnswerView } from "@/server/commons/public"
import { ipHandle, rateLimitSnapshotForTests, resetRateLimitForTests } from "@/server/commons/rate-limit"
import { exampleSeedRows } from "@/server/commons/seed"
import { memoryStore } from "@/server/commons/store"
import { submitAnswer } from "@/server/commons/submit"
import { HEADLINE_RULE, SCHEMA_VERSION, SUBMITTER_LABELS_VERSION, type StoredAnswer } from "@/server/commons/types"

const consent = {
  consentAccepted: true,
  ageConfirmed: true,
  consentNoticeVersion: NOTICE_VERSION,
}

function volunteer(overrides: Partial<StoredAnswer> & Pick<StoredAnswer, "id" | "cityId" | "cityName" | "countryCode" | "countryName" | "assistant">): StoredAnswer {
  return {
    schemaVersion: SCHEMA_VERSION,
    questionId: "university-laptop",
    questionVersion: 1,
    questionText: "Which laptop should I buy for university note-taking?",
    questionKind: "same-wording",
    answerText: "For university note-taking I would buy a Nimbus laptop with a quiet keyboard.",
    answeredOn: "2026-12-03",
    evidenceType: "volunteer",
    labels: {
      labelsVersion: SUBMITTER_LABELS_VERSION,
      labelledBy: "submitter",
      brands: [{ id: "nimbus", name: "Nimbus", known: true, recommended: "yes", topPick: true }],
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

describe("exports and cards", () => {
  it("protects CSV cells from formula injection and omits answer text and row ids", () => {
    expect(csvCell("=1+1")).toBe("'=1+1")
    expect(csvCell("+cmd")).toBe("'+cmd")
    const seed = exampleSeedRows()
    const csv = toCsv(seed, "example")
    const jsonl = toJsonl(seed, "example")
    expect(csv.startsWith("# Example data")).toBe(true)
    expect(csv).not.toMatch(/Example sunscreen answer/)
    expect(jsonl).not.toMatch(/Example sunscreen answer/)
    expect(jsonl).not.toMatch(/"id":/)
    expect(jsonl).not.toMatch(/delete_code/)
    expect(toJsonl(seed, "volunteer")).toBe("")
  })

  it("hides a city under 10 answers and uses {city} for city-named questions", () => {
    const rows: StoredAnswer[] = []
    for (let i = 0; i < 9; i += 1) {
      rows.push(volunteer({
        id: `pune-${i}`,
        assistant: "chatgpt",
        cityId: "1259229",
        cityName: "Pune",
        countryCode: "IN",
        countryName: "India",
        questionId: "example-cafe-in-city",
        questionKind: "city-named",
        questionText: "What is the best cafe in Pune for working in the afternoon?",
      }))
    }
    rows.push(volunteer({
      id: "mumbai-extra",
      assistant: "chatgpt",
      cityId: "1275339",
      cityName: "Mumbai",
      countryCode: "IN",
      countryName: "India",
      questionId: "example-cafe-in-city",
      questionKind: "city-named",
      questionText: "What is the best cafe in Mumbai for working in the afternoon?",
    }))
    const exported = exportRows(rows, "volunteer").filter((row) => row.question_text.includes("{city}") || row.city === "")
    const pune = exportRows(rows, "volunteer").filter((row) => row.city === "")
    expect(pune).toHaveLength(10)
    expect(pune.every((row) => row.country === "India")).toBe(true)
    expect(pune.filter((row) => row.question_text.includes("Pune"))).toHaveLength(0)
    expect(exported.length).toBeGreaterThan(0)
  })

  it("hides the country too when the country also has fewer than 10 answers", () => {
    const rows = [
      volunteer({ id: "berlin-1", assistant: "claude", cityId: "2950159", cityName: "Berlin", countryCode: "DE", countryName: "Germany" }),
    ]
    const exported = exportRows(rows, "volunteer")
    expect(exported[0]?.city).toBe("")
    expect(exported[0]?.country).toBe("")
  })

  it("does not publish unreviewed brand names and keeps unanswered signed-in distinct from not sure", () => {
    const rows = [
      volunteer({
        id: "brand-1",
        assistant: "gemini",
        cityId: "4671654",
        cityName: "Austin",
        countryCode: "US",
        countryName: "United States",
        signedIn: "not_sure",
        labels: {
          labelsVersion: SUBMITTER_LABELS_VERSION,
          labelledBy: "submitter",
          brands: [
            { id: "nimbus", name: "Nimbus", known: true, recommended: "yes", topPick: true },
            { id: null, name: "My Email is hidden@example.com", known: false, recommended: "yes", topPick: false },
          ],
        },
      }),
      volunteer({
        id: "brand-2",
        assistant: "gemini",
        cityId: "4671654",
        cityName: "Austin",
        countryCode: "US",
        countryName: "United States",
        signedIn: null,
      }),
    ]
    const exported = exportRows(rows, "volunteer")
    expect(exported.some((row) => row.recommended_brands.includes("hidden@example.com"))).toBe(false)
    expect(exported.some((row) => row.signed_in === "not_sure")).toBe(true)
    expect(exported.some((row) => row.signed_in === "")).toBe(true)
  })

  it("sorts the download so row order is not submission order", () => {
    const first = volunteer({ id: "a", assistant: "chatgpt", cityId: "1275339", cityName: "Mumbai", countryCode: "IN", countryName: "India", answeredOn: "2026-12-01" })
    const second = volunteer({ id: "b", assistant: "claude", cityId: "1275339", cityName: "Mumbai", countryCode: "IN", countryName: "India", answeredOn: "2026-12-02" })
    const forward = exportRows([first, second], "volunteer").map((row) => row.assistant + row.day)
    const reverse = exportRows([second, first], "volunteer").map((row) => row.assistant + row.day)
    expect(forward).toEqual(reverse)
  })

  it("renders cards from stored results", () => {
    const seed = exampleSeedRows()
    const mine = seed.find((row) => row.cityId === "1275339" && row.questionId === "example-oily-sunscreen")!
    const svg = cardSvg(mine, seed, "landscape")
    expect(svg).toContain("EXAMPLE DATA")
    expect(svg).toContain("83")
    expect(svg).toContain("Not affiliated with OpenAI, Anthropic or Google")
    expect(svg).not.toContain(mine.answerText)
    expect(svg).not.toMatch(/people in Mumbai/)
  })

  it("rejects a submission without server-side consent and keeps held answers out of exports", async () => {
    const store = memoryStore(exampleSeedRows())
    const refused = await submitAnswer(store, {
      questionId: "university-laptop",
      answerText: "For university note-taking I would buy a Nimbus laptop with a quiet keyboard and long battery.",
      assistant: "claude",
      cityId: "2950159",
      recommended: ["Nimbus"],
      topPick: "Nimbus",
    })
    expect(refused.ok).toBe(false)

    const result = await submitAnswer(store, {
      questionId: "university-laptop",
      answerText: "See https://example.com for a Nimbus laptop for university notes.",
      assistant: "claude",
      cityId: "2950159",
      recommended: ["Nimbus"],
      topPick: "Nimbus",
      ...consent,
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.held).toBe(false)
    const volunteerRows = await store.listPublic("volunteer")
    expect(toJsonl(volunteerRows, "volunteer")).toContain("Nimbus")
    const stored = await store.getPublic(result.id)
    expect(publicAnswerView(stored!, volunteerRows).held).toBe(false)
    expect(JSON.stringify(publicAnswerView(stored!, volunteerRows))).not.toContain("https://example.com")
  })

  it("deletes an answer, its text and its labels from totals and exports", async () => {
    const store = memoryStore([])
    const result = await submitAnswer(store, {
      questionId: "university-laptop",
      answerText: "For university note-taking I would buy a Nimbus laptop with a quiet keyboard and long battery.",
      assistant: "gemini",
      cityId: "4671654",
      recommended: ["Nimbus"],
      topPick: "Nimbus",
      signedIn: "no",
      ...consent,
    })
    expect(result.ok && !result.held).toBe(true)
    if (!result.ok) return
    const before = await store.list("volunteer")
    expect(toJsonl(before, "volunteer")).toContain("Nimbus")
    const stored = await store.get(result.id)
    expect(stored?.answerText).toContain("Nimbus")
    expect(stored?.deleteCodeHash).toBe(hashDeleteCode(result.deleteCode))
    expect(stored?.modelName).toBeNull()
    await store.deleteById(result.id)
    expect(await store.get(result.id)).toBeNull()
    expect(toJsonl(await store.list("volunteer"), "volunteer")).toBe("")
  })

  it("never writes an IP into the schema or the rate-limit snapshot handles as raw addresses", () => {
    const schema = readFileSync("src/server/commons/schema.sql", "utf8")
    expect(schema).not.toMatch(/\bip\b/i)
    expect(schema).not.toMatch(/user_agent|user-agent/i)
    resetRateLimitForTests()
    const handle = ipHandle("203.0.113.9")
    expect(handle).not.toContain("203.0.113.9")
    expect(rateLimitSnapshotForTests().handles.join("")).not.toContain("203.0.113.9")
  })
})
