import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { summarizeCity, summarizeResults } from "@/server/commons/compare"
import { questionById } from "@/server/commons/catalog"
import { buildMapPayload, loadMapPayload, mapDotState, publicMapJson } from "@/server/commons/map"
import { exampleSeedRows } from "@/server/commons/seed"
import { memoryStore } from "@/server/commons/store"
import { SUBMITTER_LABELS_VERSION, type StoredAnswer } from "@/server/commons/types"

function row(overrides: Partial<StoredAnswer> & Pick<StoredAnswer, "id" | "cityId" | "cityName">): StoredAnswer {
  return {
    schemaVersion: "commons-v1",
    questionId: "example-oily-sunscreen",
    questionVersion: 1,
    questionText: "Which sunscreen should I buy for oily skin?",
    questionKind: "same-wording",
    answerText: "SECRET ANSWER TEXT Harbor Gel is a good sunscreen for oily skin.",
    assistant: "chatgpt",
    countryCode: "IN",
    countryName: "India",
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
    deleteCodeHash: "delete-secret",
    unknownBrandsPending: false,
    signedIn: null,
    consentNoticeVersion: null,
    modelName: null,
    headlineRule: "top-pick-v1",
    reviewFlag: null,
    ...overrides,
  }
}

function cityRows(count: number, tops: string[], cityId = "1275339", cityName = "Mumbai"): StoredAnswer[] {
  return Array.from({ length: count }, (_, index) => row({
    id: `${cityId}-${index}`,
    cityId,
    cityName,
    labels: {
      labelsVersion: SUBMITTER_LABELS_VERSION,
      labelledBy: "submitter",
      brands: [{ id: null, name: tops[index % tops.length]!, known: true, recommended: "yes", topPick: true }],
    },
  }))
}

describe("map dot state", () => {
  it("uses a hollow grey count under 10, with no pick", () => {
    const summary = summarizeCity(cityRows(6, ["Harbor"]), {
      evidenceType: "example",
      questionId: "example-oily-sunscreen",
      questionKind: "same-wording",
      cityId: "1275339",
      cityName: "Mumbai",
    })
    const state = mapDotState(summary)
    expect(state.kind).toBe("few")
    expect(state.hollow).toBe(true)
    expect(state.pickLabel).toBeNull()
    expect(state.caption).toBe("6 answers, 4 more to show a pick")
    expect(state.invite).toBe("6 answers, 4 more to show a pick")
    expect(state.colorName).toBe("Under 10 answers")
  })

  it("colours the leading pick with counts only from 10 to 29", () => {
    const summary = summarizeCity(cityRows(18, ["Harbor", "Harbor", "Lumen"]), {
      evidenceType: "example",
      questionId: "example-oily-sunscreen",
      questionKind: "same-wording",
      cityId: "1275339",
      cityName: "Mumbai",
    })
    const state = mapDotState(summary)
    expect(state.kind).toBe("counts")
    expect(state.hollow).toBe(false)
    expect(state.pickLabel).toBe("Harbor")
    expect(state.caption).toBe("12 of 18 picked Harbor")
    expect(state.caption).not.toMatch(/%/)
  })

  it("colours the leading pick with percentages at 30 or more", () => {
    const rows = [
      ...cityRows(20, ["Harbor"]),
      ...cityRows(10, ["Lumen"]).map((item, index) => ({ ...item, id: `lumen-${index}` })),
    ]
    const summary = summarizeCity(rows, {
      evidenceType: "example",
      questionId: "example-oily-sunscreen",
      questionKind: "same-wording",
      cityId: "1275339",
      cityName: "Mumbai",
    })
    const state = mapDotState(summary)
    expect(state.kind).toBe("percent")
    expect(state.pickLabel).toBe("Harbor")
    expect(state.caption).toBe("67% of 30 picked Harbor")
  })

  it("uses a neutral colour for a tie, never a brand colour", () => {
    const summary = summarizeCity(cityRows(12, ["Harbor", "Lumen"]), {
      evidenceType: "example",
      questionId: "example-oily-sunscreen",
      questionKind: "same-wording",
      cityId: "1275339",
      cityName: "Mumbai",
    })
    const state = mapDotState(summary)
    expect(state.kind).toBe("tie")
    expect(state.colorName).toBe("Two-way tie")
    expect(state.pickLabel).toBe("Harbor and Lumen")
    expect(state.caption).toBe("Harbor and Lumen tied")
    expect(state.caption).not.toMatch(/top pick/i)
    expect(state.color2).toBeTruthy()
  })

  it("keeps a three-way tie neutral", () => {
    const summary = summarizeCity(cityRows(12, ["Harbor", "Lumen", "Northstar"]), {
      evidenceType: "example",
      questionId: "example-oily-sunscreen",
      questionKind: "same-wording",
      cityId: "1275339",
      cityName: "Mumbai",
    })
    const state = mapDotState(summary)
    expect(state.kind).toBe("tie")
    expect(state.colorName).toBe("Tie")
    expect(state.color2).toBeNull()
    expect(state.caption).not.toMatch(/top pick/i)
  })
})

describe("map counts and privacy", () => {
  it("matches the comparison counts for the same city", async () => {
    const seed = exampleSeedRows()
    const store = memoryStore(seed)
    const question = questionById("example-oily-sunscreen")!
    const payload = await loadMapPayload(store, question)
    for (const city of payload.cities) {
      const summary = summarizeCity(seed, {
        evidenceType: "example",
        questionId: question.id,
        questionKind: question.kind,
        cityId: city.cityId,
        cityName: city.cityName,
      })
      expect(city.answerCount).toBe(summary.answerCount)
      expect(payload.results[city.cityId]?.summary.topPicks).toEqual(summary.topPicks)
      if (summary.answerCount >= 10) {
        const compared = summarizeResults(seed, {
          evidenceType: "example",
          questionId: question.id,
          questionKind: question.kind,
          cityId: city.cityId,
          cityName: city.cityName,
          countryCode: "IN",
          countryName: city.countryName,
        })
        if (compared.groupKind === "city") {
          expect(city.answerCount).toBe(compared.answerCount)
          expect(payload.results[city.cityId]?.summary.topPicks).toEqual(compared.topPicks)
        }
      }
    }
    expect(payload.cities.some((city) => city.band === "percent")).toBe(true)
    expect(payload.cities.some((city) => city.band === "counts" && city.kind !== "tie")).toBe(true)
    expect(payload.cities.some((city) => city.band === "hidden")).toBe(true)
    expect(payload.cities.some((city) => city.kind === "tie")).toBe(true)
  })

  it("keeps answer text, held answers, unreviewed names and delete codes out of the API payload", async () => {
    const held = row({
      id: "held-1",
      cityId: "1275339",
      cityName: "Mumbai",
      moderationStatus: "held",
      answerText: "HELD SECRET ANSWER TEXT",
    })
    const unlisted = row({
      id: "unlisted-1",
      cityId: "1275339",
      cityName: "Mumbai",
      labels: {
        labelsVersion: SUBMITTER_LABELS_VERSION,
        labelledBy: "submitter",
        brands: [{ id: null, name: "Zephyr Sun Milk", known: false, recommended: "yes", topPick: true }],
      },
    })
    const store = memoryStore([...cityRows(10, ["Harbor"]), held, unlisted])
    const payload = await loadMapPayload(store, questionById("example-oily-sunscreen")!)
    const json = publicMapJson(payload)
    expect(json).not.toContain("SECRET ANSWER TEXT")
    expect(json).not.toContain("HELD SECRET")
    expect(json).not.toContain("delete-secret")
    expect(json).not.toContain("Zephyr Sun Milk")
    expect(json).not.toContain("answerText")
    expect(json).not.toContain("deleteCode")
    expect(payload.cities.find((city) => city.cityId === "1275339")?.answerCount).toBe(11)
    const source = readFileSync(join(process.cwd(), "src/server/commons/store.ts"), "utf8")
    const groupedStart = source.indexOf("group by city_id, city_name, country_code, country_name")
    expect(groupedStart).toBeGreaterThan(0)
    expect(source.slice(groupedStart - 280, groupedStart)).not.toContain("answer_text")
    const listedStart = source.indexOf("async listAcceptedForMap(evidenceType, questionId) {\n      const { rows } = await pool.query")
    expect(listedStart).toBeGreaterThan(0)
    expect(source.slice(listedStart, listedStart + 280)).toContain("PUBLIC_COLUMNS")
    expect(source.slice(listedStart, listedStart + 280)).not.toContain("answer_text")
  })

  it("shows each city-named city its own top pick and does not rank cities", async () => {
    const question = questionById("example-cafe-in-city")!
    const payload = buildMapPayload({
      question,
      counts: await memoryStore(exampleSeedRows()).countAcceptedByCity("example", question.id),
      rows: await memoryStore(exampleSeedRows()).listAcceptedForMap("example", question.id),
    })
    const mumbai = payload.results["1275339"]
    const delhi = payload.results["1273294"]
    expect(mumbai?.headline).toMatch(/Mumbai/)
    expect(delhi?.headline).toMatch(/Delhi/)
    expect(mumbai?.note).toMatch(/Agreement in Mumbai/)
    expect(mumbai?.note).toMatch(/not ranked against other cities|not compared with other cities/)
    expect(mumbai?.headline).not.toMatch(/Delhi|London|Tokyo/)
    expect(delhi?.headline).not.toMatch(/Mumbai|London|Tokyo/)
    expect(payload.cities.every((city) => city.colorName !== "Kettle and Fig" && city.color !== "#e24b2a")).toBe(true)
    const mumbaiPick = payload.results["1275339"]?.summary.leadingTopPick
    const londonPick = payload.results["2643743"]?.summary.leadingTopPick
    const yorkPick = payload.results["5128581"]?.summary.leadingTopPick
    expect(mumbaiPick).toBeTruthy()
    expect(londonPick).toBeTruthy()
    expect(yorkPick).toBeTruthy()
    expect(new Set([mumbaiPick, londonPick, yorkPick]).size).toBe(3)
  })

  it("keeps under-10 cities out of the download", async () => {
    const { exportRows } = await import("@/server/commons/export")
    const seed = exampleSeedRows().filter((row) => row.questionId === "example-oily-sunscreen")
    const exported = exportRows(seed, "example")
    const hidden = ["Ahmedabad", "Pune", "Kolkata", "Tokyo"]
    for (const city of hidden) {
      expect(exported.some((row) => row.city === city)).toBe(false)
    }
    expect(exported.some((row) => row.city === "Mumbai")).toBe(true)
  })

  it("defaults the map question to the same-wording sunscreen example", async () => {
    const { mapQuestion } = await import("@/server/commons/catalog")
    expect(mapQuestion().id).toBe("example-oily-sunscreen")
    expect(mapQuestion().kind).toBe("same-wording")
  })
})
