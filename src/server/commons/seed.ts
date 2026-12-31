import { brandsForQuestion, cityById, questionById, renderQuestionText } from "./catalog"
import { HEADLINE_RULE, SUBMITTER_LABELS_VERSION, SCHEMA_VERSION, EXAMPLE_CITY_IDS, type Assistant, type StoredAnswer, type SubmitterLabels } from "./types"

const ASSISTANTS: Assistant[] = ["chatgpt", "claude", "gemini"]

/** Extra example cities so the map can show every sample band, including a tie. */
export const EXAMPLE_MAP_CITY_IDS = [
  "2643743", // London
  "5128581", // New York City
  "1850147", // Tokyo
  "2988507", // Paris
] as const

function labels(questionId: string, top: string, extras: string[] = []): SubmitterLabels {
  const names = [top, ...extras.filter((name) => name !== top)]
  const known = brandsForQuestion(questionId)
  return {
    labelsVersion: SUBMITTER_LABELS_VERSION,
    labelledBy: "submitter",
    brands: names.map((name) => ({
      id: known.find((brand) => brand.name === name)?.id ?? null,
      name,
      known: true,
      recommended: "yes" as const,
      topPick: name === top,
    })),
  }
}

function exampleAnswer(partial: Omit<StoredAnswer, "schemaVersion" | "evidenceType" | "labels" | "labelsVersion" | "labelledBy" | "judgeLabels" | "judgeLabelsVersion" | "deleteCodeHash" | "unknownBrandsPending" | "moderationStatus" | "moderationReason" | "signedIn" | "consentNoticeVersion" | "modelName" | "headlineRule" | "reviewFlag"> & { top: string; extras?: string[] }): StoredAnswer {
  return {
    ...partial,
    schemaVersion: SCHEMA_VERSION,
    evidenceType: "example",
    labels: labels(partial.questionId, partial.top, partial.extras),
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
    headlineRule: HEADLINE_RULE,
    reviewFlag: null,
  }
}

function cityMeta(id: string) {
  const city = cityById(id)
  if (!city) throw new Error(`Missing seed city ${id}`)
  return city
}

/** Example rows only. Volunteer and API tables stay separate. */
export function exampleSeedRows(): StoredAnswer[] {
  const sunscreen = questionById("example-oily-sunscreen")
  const cafe = questionById("example-cafe-in-city")
  if (!sunscreen || !cafe) throw new Error("Example questions missing")
  const rows: StoredAnswer[] = []
  const sunscreenTops = ["Harbor", "Lumen", "Northstar", "Vale"]
  const cafeTopsByCity: Record<string, string[]> = {
    "1275339": ["Kettle and Fig", "Saffron Lane", "Blue Courtyard"],
    "1273294": ["Nightjar", "Paper Boat Cafe", "Kettle and Fig"],
    "1277333": ["Blue Courtyard", "Marigold Room", "Saffron Lane"],
    "1269843": ["Copper Finch", "Kettle and Fig", "Nightjar"],
    "1264527": ["River Stone", "Blue Courtyard", "Paper Boat Cafe"],
    "1275004": ["Saffron Lane", "Marigold Room", "Kettle and Fig"],
    "1259229": ["Paper Boat Cafe", "Kettle and Fig"],
    "1279233": ["Marigold Room", "Copper Finch"],
  }

  // Mumbai sunscreen: 84 answers → percentages. Delhi: 18 → counts and a tie. Pune: 6 → not enough.
  const sunscreenCounts: Record<string, number> = {
    "1275339": 84,
    "1273294": 18,
    "1277333": 12,
    "1269843": 11,
    "1264527": 10,
    "1275004": 9,
    "1259229": 6,
    "1279233": 4,
    "2643743": 16,
    "5128581": 36,
    "1850147": 8,
    "2988507": 14,
  }
  const sunscreenLead: Record<string, string> = {
    "1277333": "Harbor",
    "1269843": "Lumen",
    "1264527": "Northstar",
    "2643743": "Harbor",
    "5128581": "Lumen",
  }

  let n = 0
  const sunscreenCities = [...EXAMPLE_CITY_IDS, ...EXAMPLE_MAP_CITY_IDS]
  for (const cityId of sunscreenCities) {
    const city = cityMeta(cityId)
    const count = sunscreenCounts[cityId] ?? 0
    for (let i = 0; i < count; i += 1) {
      const assistant = ASSISTANTS[i % 3]!
      const top = cityId === "1275339"
        ? (i < 52 ? "Harbor" : i < 70 ? "Lumen" : "Northstar")
        : cityId === "2988507"
          ? (i < 7 ? "Harbor" : "Lumen")
          : sunscreenLead[cityId]
            ? (i < Math.ceil(count * 0.7) ? sunscreenLead[cityId]! : sunscreenTops[i % sunscreenTops.length]!)
            : sunscreenTops[i % sunscreenTops.length]!
      n += 1
      rows.push(exampleAnswer({
        id: `example-sunscreen-${n}`,
        questionId: sunscreen.id,
        questionVersion: sunscreen.version,
        questionText: sunscreen.text,
        questionKind: sunscreen.kind,
        answerText: `Example sunscreen answer ${n} for ${city.name}. ${top} is the pick for oily skin. Harbor, Lumen and Northstar are fictional brands.`,
        assistant,
        cityId: city.id,
        cityName: city.name,
        countryCode: city.country,
        countryName: city.countryName,
        answeredOn: "2026-12-01",
        top,
        extras: ["Harbor", "Lumen"],
      }))
    }
  }

  const cafeCounts: Record<string, number> = {
    "1275339": 32,
    "1273294": 14,
    "1277333": 11,
    "1269843": 8,
    "1264527": 7,
    "1275004": 5,
    "1259229": 4,
    "1279233": 3,
    "2643743": 16,
    "5128581": 36,
    "1850147": 7,
    "2988507": 12,
  }
  const cafeTopsExtra: Record<string, string[]> = {
    "2643743": ["Thames Cup", "Canal Ledger"],
    "5128581": ["Hudson Mug", "Canal Ledger"],
    "1850147": ["Lantern Counter", "Canal Ledger"],
    "2988507": ["Seine Bench", "Canal Ledger"],
  }
  for (const cityId of sunscreenCities) {
    const city = cityMeta(cityId)
    const count = cafeCounts[cityId] ?? 0
    const tops = cafeTopsByCity[cityId] ?? cafeTopsExtra[cityId] ?? ["Kettle and Fig"]
    for (let i = 0; i < count; i += 1) {
      const assistant = ASSISTANTS[i % 3]!
      const top = cityId === "1273294"
        ? tops[i % 2]!
        : i < Math.ceil(count * 0.6) ? tops[0]! : tops[i % tops.length]!
      n += 1
      rows.push(exampleAnswer({
        id: `example-cafe-${n}`,
        questionId: cafe.id,
        questionVersion: cafe.version,
        questionText: renderQuestionText(cafe, city.name),
        questionKind: cafe.kind,
        answerText: `Example cafe answer ${n}. In ${city.name}, ${top} is a good cafe for working in the afternoon. These place names are fictional.`,
        assistant,
        cityId: city.id,
        cityName: city.name,
        countryCode: city.country,
        countryName: city.countryName,
        answeredOn: "2026-12-02",
        top,
        extras: tops,
      }))
    }
  }

  // Keep known brand names honest.
  for (const row of rows) {
    const known = new Set(brandsForQuestion(row.questionId).map((brand) => brand.name))
    for (const brand of row.labels?.brands ?? []) {
      if (!known.has(brand.name)) throw new Error(`Seed brand ${brand.name} is not in the known list`)
    }
  }
  return rows
}

export async function seedExampleIfEmpty(store: { list: (type: "example") => Promise<StoredAnswer[]>; insert: (row: StoredAnswer) => Promise<void> }): Promise<number> {
  const existing = await store.list("example")
  if (existing.length > 0) return 0
  const rows = exampleSeedRows()
  for (const row of rows) await store.insert(row)
  return rows.length
}
