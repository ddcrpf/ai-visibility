import { readFileSync } from "node:fs"
import { join } from "node:path"

import { cityById, mapQuestion, renderQuestionText } from "./catalog"
import { assistantSplitLine, summarizeCity, type GroupSummary } from "./compare"
import { formatSharePercent, sampleBand } from "./thresholds"
import { landView } from "./map-geometry"
import type { MapCityResult, MapDot, MapLegendItem, MapPayload } from "./map-types"
import { OTHER_NAMES, type EvidenceType, type PublicAnswer, type QuestionSpec } from "./types"
import type { CityAnswerCount, CommonsStore } from "./store"

export type { MapPayload } from "./map-types"

export const MAP_NEUTRAL = "#8d7d68"
export const MAP_HOLLOW = "#b7a894"
export const MAP_CITY_PICK = "#d8cbb8"

const BRAND_COLORS: Record<string, string> = {
  Harbor: "#e24b2a",
  Lumen: "#2a6fdb",
  Northstar: "#1f8a4c",
  Vale: "#c9a227",
  Cedar: "#7a4bb5",
  "Kettle and Fig": "#e24b2a",
  "Saffron Lane": "#d97706",
  "Blue Courtyard": "#2563eb",
  Nightjar: "#7c3aed",
  "Paper Boat Cafe": "#0f766e",
  "River Stone": "#b45309",
  "Marigold Room": "#ca8a04",
  "Copper Finch": "#be185d",
}

function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ""
  if (names.length === 2) return `${names[0]} and ${names[1]}`
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`
}

export function brandColor(name: string): string {
  return BRAND_COLORS[name] ?? MAP_NEUTRAL
}

/** Dot colour and caption from the existing sample-size rules. */
export function mapDotState(
  summary: GroupSummary,
  questionKind: QuestionSpec["kind"] = "same-wording",
): Pick<MapDot, "kind" | "hollow" | "color" | "color2" | "colorName" | "pickLabel" | "caption" | "invite"> {
  const band = sampleBand(summary.answerCount)
  if (band === "hidden") {
    const need = Math.max(0, 10 - summary.answerCount)
    const invite = `${summary.answerCount} answers, ${need} more to show a pick`
    return {
      kind: "few",
      hollow: true,
      color: MAP_HOLLOW,
      color2: null,
      colorName: "Under 10 answers",
      pickLabel: null,
      caption: invite,
      invite,
    }
  }
  if (summary.tiedNames.length > 1) {
    const names = joinNames(summary.tiedNames)
    const twoWay = summary.tiedNames.length === 2 && questionKind !== "city-named"
    return {
      kind: "tie",
      hollow: false,
      color: twoWay ? brandColor(summary.tiedNames[0]!) : MAP_NEUTRAL,
      color2: twoWay ? brandColor(summary.tiedNames[1]!) : null,
      colorName: twoWay ? "Two-way tie" : "Tie",
      pickLabel: names,
      caption: `${names} tied`,
      invite: null,
    }
  }
  if (summary.specialLead || !summary.leadingTopPick) {
    const label = summary.specialLead ?? "No top pick"
    return {
      kind: "neutral",
      hollow: false,
      color: MAP_NEUTRAL,
      color2: null,
      colorName: label === OTHER_NAMES ? OTHER_NAMES : label,
      pickLabel: label,
      caption: label,
      invite: null,
    }
  }
  const leading = summary.topPicks.find((pick) => pick.name === summary.leadingTopPick)
  const count = leading?.count ?? 0
  const pick = summary.leadingTopPick
  const caption = band === "percent"
    ? `${formatSharePercent(count, summary.answerCount)} of ${summary.answerCount} picked ${pick}`
    : `${count} of ${summary.answerCount} picked ${pick}`
  if (questionKind === "city-named") {
    return {
      kind: band === "percent" ? "percent" : "counts",
      hollow: false,
      color: MAP_CITY_PICK,
      color2: null,
      colorName: "City pick",
      pickLabel: pick,
      caption,
      invite: null,
    }
  }
  return {
    kind: band === "percent" ? "percent" : "counts",
    hollow: false,
    color: brandColor(pick),
    color2: null,
    colorName: pick,
    pickLabel: pick,
    caption,
    invite: null,
  }
}

export function cityResultCopy(summary: GroupSummary, questionKind: QuestionSpec["kind"]): { headline: string; note: string } {
  const city = summary.groupLabel
  if (summary.band === "hidden") {
    return {
      headline: `${summary.answerCount} answers from ${city} so far. 10 are needed before a split is shown.`,
      note: questionKind === "city-named"
        ? `${city} stays on its own. City-named questions are not compared with other cities.`
        : `Compared with answers shared from ${city}.`,
    }
  }
  if (summary.tiedNames.length > 1) {
    return {
      headline: `${joinNames(summary.tiedNames)} tied in ${city}.`,
      note: questionKind === "city-named"
        ? `This is ${city}'s own result. City-named questions are not ranked against other cities.`
        : `Compared with answers shared from ${city}.`,
    }
  }
  if (summary.specialLead) {
    return {
      headline: `${summary.specialLead} was the most common result in ${city}.`,
      note: questionKind === "city-named"
        ? `This is ${city}'s own result. City-named questions are not ranked against other cities.`
        : `Compared with answers shared from ${city}.`,
    }
  }
  const leading = summary.topPicks.find((pick) => pick.name === summary.leadingTopPick)
  if (!leading || !summary.leadingTopPick) {
    return {
      headline: `${city} has no reviewed top pick yet.`,
      note: `Compared with answers shared from ${city}.`,
    }
  }
  if (summary.band === "counts") {
    return {
      headline: `${leading.count} of ${summary.answerCount} in ${city} picked ${summary.leadingTopPick}.`,
      note: questionKind === "city-named"
        ? `Agreement in ${city}: ${leading.count} of ${summary.answerCount}. This is ${city}'s own pick. City-named questions are not ranked against other cities.`
        : `Compared with answers shared from ${city}. Counts only, because there are fewer than 30 answers.`,
    }
  }
  const pct = formatSharePercent(leading.count, summary.answerCount)
  return {
    headline: `${pct} of ${summary.answerCount} in ${city} picked ${summary.leadingTopPick}.`,
    note: questionKind === "city-named"
      ? `Agreement in ${city}: ${pct} of ${summary.answerCount}. This is ${city}'s own pick. City-named questions are not ranked against other cities.`
      : `Compared with answers shared from ${city}.`,
  }
}

function evidenceFor(question: QuestionSpec): EvidenceType {
  return question.example ? "example" : "volunteer"
}

export function buildMapPayload(input: {
  question: QuestionSpec
  counts: readonly CityAnswerCount[]
  rows: readonly PublicAnswer[]
}): MapPayload {
  const evidenceType = evidenceFor(input.question)
  const accepted = input.rows.filter((row) =>
    row.evidenceType === evidenceType
    && row.questionId === input.question.id
    && row.moderationStatus === "accepted",
  )
  const cities: MapDot[] = []
  const results: Record<string, MapCityResult> = {}
  const legend = new Map<string, MapLegendItem>()

  for (const count of input.counts) {
    const city = cityById(count.cityId)
    if (!city) continue
    const summary = summarizeCity(accepted, {
      evidenceType,
      questionId: input.question.id,
      questionKind: input.question.kind,
      cityId: count.cityId,
      cityName: count.cityName,
    })
    const state = mapDotState(summary, input.question.kind)
    const dot: MapDot = {
      cityId: count.cityId,
      cityName: count.cityName,
      countryName: count.countryName,
      lat: city.lat,
      lon: city.lon,
      answerCount: count.answerCount,
      band: summary.band,
      ...state,
    }
    cities.push(dot)
    const copy = cityResultCopy(summary, input.question.kind)
    results[count.cityId] = {
      cityId: count.cityId,
      cityName: count.cityName,
      headline: copy.headline,
      note: copy.note,
      summary,
      assistantLines: summary.assistantSplit.map((item) => assistantSplitLine(item)),
    }
    legend.set(state.colorName, { name: state.colorName, color: state.color, color2: state.color2, hollow: state.hollow })
  }

  cities.sort((a, b) => a.cityName.localeCompare(b.cityName))
  const legendItems = [...legend.values()].sort((a, b) => a.name.localeCompare(b.name))
  return {
    questionId: input.question.id,
    questionText: renderQuestionText(input.question),
    questionKind: input.question.kind,
    example: input.question.example,
    evidenceType,
    totalAnswers: input.counts.reduce((sum, row) => sum + row.answerCount, 0),
    cities,
    legend: legendItems,
    results,
  }
}

export async function loadMapPayload(store: CommonsStore, question = mapQuestion()): Promise<MapPayload> {
  const evidenceType = evidenceFor(question)
  const counts = await store.countAcceptedByCity(evidenceType, question.id)
  const rows = await store.listAcceptedForMap(evidenceType, question.id)
  return buildMapPayload({ question, counts, rows })
}

export function publicMapJson(payload: MapPayload): string {
  return JSON.stringify(payload)
}

type LandFile = {
  features: { geometry: { type: string; coordinates: unknown } }[]
}

function projectPoint(lon: number, lat: number, kind: "world" | "india" | "region"): string {
  const { box, view } = landView(kind)
  const x = box.x + ((lon - view.west) / (view.east - view.west)) * box.w
  const y = box.y + ((view.north - lat) / (view.north - view.south)) * box.h
  return `${x.toFixed(1)},${y.toFixed(1)}`
}

function ringPath(ring: number[][], kind: "world" | "india" | "region"): string {
  return ring.map((point, index) => `${index === 0 ? "M" : "L"}${projectPoint(point[0]!, point[1]!, kind)}`).join("") + "Z"
}

function geometryPath(geometry: { type: string; coordinates: unknown }, kind: "world" | "india" | "region"): string {
  if (geometry.type === "Polygon") {
    return (geometry.coordinates as number[][][]).map((ring) => ringPath(ring, kind)).join("")
  }
  if (geometry.type === "MultiPolygon") {
    return (geometry.coordinates as number[][][][]).map((polygon) => polygon.map((ring) => ringPath(ring, kind)).join("")).join("")
  }
  return ""
}

let landCache: LandFile | undefined

function loadLand(): LandFile {
  landCache ??= JSON.parse(readFileSync(join(process.cwd(), "data/commons/ne_110m_land.geojson"), "utf8")) as LandFile
  return landCache
}

export function landPaths(kind: "world" | "india" | "region"): string[] {
  return loadLand().features.map((feature) => geometryPath(feature.geometry, kind)).filter(Boolean)
}

export { dotRadius, projectCity } from "./map-geometry"
