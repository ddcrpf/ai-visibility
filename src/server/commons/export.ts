import { createHash } from "node:crypto"

import { csvCell } from "./privacy"
import type { EvidenceType, StoredAnswer } from "./types"

export const EXPORT_DICTIONARY = [
  { field: "question_id", meaning: "Question identifier from data/commons/questions.json." },
  { field: "question_version", meaning: "Question version from the questions file." },
  { field: "question_text", meaning: "Our question text. City-named questions use {city} when the city is hidden." },
  { field: "question_type", meaning: "same-wording or city-named." },
  { field: "assistant", meaning: "chatgpt, claude or gemini." },
  { field: "recommended_brands", meaning: "Reviewed brand names the submitter marked as recommended." },
  { field: "top_pick", meaning: "Reviewed top pick, or empty." },
  { field: "country", meaning: "Country name, or empty when hidden." },
  { field: "city", meaning: "City name, or empty when hidden." },
  { field: "day", meaning: "Calendar day only. No clock time." },
  { field: "evidence_type", meaning: "example, volunteer or api. These files are never pooled." },
  { field: "label_source", meaning: "Who made the labels. Submitter labels use submitter." },
  { field: "label_version", meaning: "Version of the labels." },
  { field: "signed_in", meaning: "yes, no, not_sure, or empty when the question was left unanswered." },
] as const

function accepted(rows: readonly StoredAnswer[], evidenceType: EvidenceType): StoredAnswer[] {
  return rows.filter((row) => row.evidenceType === evidenceType && row.moderationStatus === "accepted" && !row.unknownBrandsPending)
}

function reviewedBrands(row: StoredAnswer): string[] {
  return (row.labels?.brands ?? [])
    .filter((brand) => brand.known && brand.recommended === "yes")
    .map((brand) => brand.name)
}

function topPick(row: StoredAnswer): string {
  return (row.labels?.brands ?? []).find((brand) => brand.known && brand.topPick && brand.recommended === "yes")?.name ?? ""
}

function countWhere(rows: readonly StoredAnswer[], predicate: (row: StoredAnswer) => boolean): number {
  return rows.filter(predicate).length
}

export function exportable(rows: readonly StoredAnswer[], evidenceType: EvidenceType): StoredAnswer[] {
  return accepted(rows, evidenceType)
}

export function exportRecord(row: StoredAnswer, pool: readonly StoredAnswer[]) {
  const group = accepted(pool, row.evidenceType)
  const cityCount = countWhere(group, (item) =>
    item.questionId === row.questionId && item.assistant === row.assistant && item.cityId === row.cityId,
  )
  const countryCount = countWhere(group, (item) =>
    item.questionId === row.questionId && item.assistant === row.assistant && item.countryCode === row.countryCode,
  )
  const hideCity = cityCount < 10
  const hideCountry = hideCity && countryCount < 10
  const questionText = hideCity && row.questionKind === "city-named"
    ? row.questionText.replaceAll(row.cityName, "{city}")
    : row.questionText
  return {
    question_id: row.questionId,
    question_version: row.questionVersion,
    question_text: questionText,
    question_type: row.questionKind,
    assistant: row.assistant,
    recommended_brands: reviewedBrands(row).join("|"),
    top_pick: topPick(row),
    country: hideCountry ? "" : row.countryName,
    city: hideCity ? "" : row.cityName,
    day: row.answeredOn,
    evidence_type: row.evidenceType,
    label_source: row.labelledBy ?? "",
    label_version: row.labelsVersion ?? "",
    signed_in: row.signedIn ?? "",
  }
}

function sortKey(record: ReturnType<typeof exportRecord>): string {
  return createHash("sha256").update(JSON.stringify(record)).digest("hex")
}

export function exportRows(rows: readonly StoredAnswer[], evidenceType: EvidenceType) {
  return exportable(rows, evidenceType)
    .map((row) => exportRecord(row, rows))
    .sort((a, b) => sortKey(a).localeCompare(sortKey(b)))
}

export function toJsonl(rows: readonly StoredAnswer[], evidenceType: EvidenceType): string {
  const exported = exportRows(rows, evidenceType)
  return exported.map((row) => JSON.stringify(row)).join("\n") + (exported.length ? "\n" : "")
}

export function toCsv(rows: readonly StoredAnswer[], evidenceType: EvidenceType): string {
  const header = EXPORT_DICTIONARY.map((item) => item.field).join(",")
  const lines = exportRows(rows, evidenceType).map((record) =>
    EXPORT_DICTIONARY.map((item) => csvCell(record[item.field as keyof typeof record] as string | number)).join(","),
  )
  const banner = evidenceType === "example" ? "# Example data\n" : ""
  return `${banner}${header}\n${lines.join("\n")}${lines.length ? "\n" : ""}`
}

export function dictionaryText(): string {
  return [
    "Public dataset. Terms for the dataset are not decided yet.",
    ...EXPORT_DICTIONARY.map((item) => `${item.field}: ${item.meaning}`),
    "Known limit: published page counts plus a download with hidden cities can still narrow a hidden city by subtraction. The download itself does not publish those counts.",
  ].join("\n")
}
