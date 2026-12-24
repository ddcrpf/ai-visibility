import { findMentions, type EntitySpec } from "../measurement/analysis/entities"
import { nameAppearsIn } from "./privacy"
import type { BrandSpec } from "./types"
import { MAX_BRAND_NAME_CHARS, MAX_BRANDS_PER_ANSWER } from "./types"

export type BrandCandidate = {
  name: string
  known: boolean
  source: "known" | "heading" | "bold" | "list" | "added"
}

const HEADING = /^\s{0,3}#{1,6}\s+(.+)$/gmu
const NUMBERED = /^\s*\d{1,2}[.)]\s+(.+)$/gmu
const BOLD = /(\*\*|__)(?=\S)([^*_\n]{1,80}?)\1/gu
const BULLET = /^\s*[-*+•]\s+(.+)$/gmu
const TABLE_ROW = /^\s*\|([^|\n]+)\|/gmu
const ATTRIBUTE = /^(oil[- ]free|rated|price|size|spf|pa\+|best for|lightweight|for humid)/i
const COMMON_HEADING = /^(texture|step\s*\d+|quick verdict|final tip|top picks?|verdict|summary|conclusion|notes?|pros|cons|ingredients?|how to use|why it works)$/i

function entitiesOf(brands: readonly BrandSpec[]): EntitySpec[] {
  return brands.map((brand) => ({ id: brand.id, name: brand.name, aliases: brand.aliases }))
}

function knownName(name: string, brands: readonly BrandSpec[]): BrandSpec | undefined {
  const needle = name.trim().toLowerCase()
  return brands.find((brand) =>
    brand.name.toLowerCase() === needle || brand.aliases.some((alias) => alias.toLowerCase() === needle),
  )
}

function knownInside(text: string, brands: readonly BrandSpec[]): BrandSpec | undefined {
  return brands.find((brand) => nameAppearsIn(text, brand.name, brand.aliases))
}

function cleanName(raw: string): string {
  return raw
    .replace(/[*_`]/g, "")
    .replace(/^\d+[.)]\s*/, "")
    .split(/\s+[–—-]\s+|:\s+|\s+₹/)[0]!
    .replace(/\s+/g, " ")
    .trim()
}

function looksLikeBrandName(name: string): boolean {
  if (name.length < 2 || name.length > MAX_BRAND_NAME_CHARS) return false
  if (name.endsWith(":")) return false
  if (COMMON_HEADING.test(name) || ATTRIBUTE.test(name)) return false
  if (/₹|rs\.?\s*\d|\/\d|%\s*off|reviews?/i.test(name) && !/\p{L}/u.test(name)) return false
  if (/^\d+[.)]?\s*$/.test(name) || /rated\s+\d/i.test(name)) return false
  const words = name.split(" ")
  if (words.length > 8) return false
  return words.some((word) => /\p{L}/u.test(word))
}

function addCandidate(
  found: Map<string, BrandCandidate>,
  name: string,
  brands: readonly BrandSpec[],
  source: BrandCandidate["source"],
) {
  const cleaned = cleanName(name)
  if (!cleaned || cleaned.endsWith(":") || COMMON_HEADING.test(cleaned)) return
  const known = knownName(cleaned, brands) ?? knownInside(cleaned, brands)
  if (known) {
    found.set(known.name.toLowerCase(), { name: known.name, known: true, source: source === "known" ? "known" : source })
    return
  }
  if (!looksLikeBrandName(cleaned)) return
  const key = cleaned.toLowerCase()
  if (!found.has(key)) found.set(key, { name: cleaned, known: false, source })
}

/** Candidate brands from known mentions, headings, lists, bold names and the first column of a Markdown table. */
export function suggestBrands(answer: string, brands: readonly BrandSpec[]): BrandCandidate[] {
  const found = new Map<string, BrandCandidate>()
  const configured = entitiesOf(brands)
  for (const mention of findMentions(answer, configured)) {
    const brand = brands.find((item) => item.id === mention.entityId)
    if (!brand) continue
    found.set(brand.name.toLowerCase(), { name: brand.name, known: true, source: "known" })
  }
  for (const match of answer.matchAll(HEADING)) addCandidate(found, match[1] ?? "", brands, "heading")
  for (const match of answer.matchAll(NUMBERED)) addCandidate(found, match[1] ?? "", brands, "list")
  for (const match of answer.matchAll(BOLD)) addCandidate(found, match[2] ?? "", brands, "bold")
  for (const match of answer.matchAll(BULLET)) addCandidate(found, match[1] ?? "", brands, "list")
  for (const match of answer.matchAll(TABLE_ROW)) {
    const cell = (match[1] ?? "").trim()
    if (!cell || /^:?-{3,}:?$/.test(cell) || /^(name|brand|product)$/i.test(cell)) continue
    addCandidate(found, cell, brands, "list")
  }
  for (const line of answer.split("\n")) {
    const lead = line.trim().match(/^(.{2,60}?)\s+(?:is|are|was)\b/u)
    if (lead?.[1]) addCandidate(found, lead[1], brands, "list")
  }
  return [...found.values()].slice(0, MAX_BRANDS_PER_ANSWER)
}

export function isKnownBrand(name: string, brands: readonly BrandSpec[]): boolean {
  return knownName(name, brands) !== undefined
}

export function canonicalBrandName(name: string, brands: readonly BrandSpec[]): string {
  return knownName(name, brands)?.name ?? name.trim()
}
