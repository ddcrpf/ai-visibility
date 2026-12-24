import { findMentions, type EntitySpec } from "../measurement/analysis/entities"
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
const NESTED_BULLET = /^\s+[-*+•]\s+(.+)$/gmu
const ATTRIBUTE = /^(oil[- ]free|rated|price|size|spf|pa\+|best for|lightweight|for humid)/i

function entitiesOf(brands: readonly BrandSpec[]): EntitySpec[] {
  return brands.map((brand) => ({ id: brand.id, name: brand.name, aliases: brand.aliases }))
}

function knownName(name: string, brands: readonly BrandSpec[]): BrandSpec | undefined {
  const needle = name.trim().toLowerCase()
  return brands.find((brand) =>
    brand.name.toLowerCase() === needle || brand.aliases.some((alias) => alias.toLowerCase() === needle),
  )
}

function cleanName(raw: string): string {
  return raw
    .replace(/[*_`]/g, "")
    .replace(/^\d+[.)]\s*/, "")
    .split(/\s+[–—]\s+|\s+-\s+₹|\s+₹/)[0]!
    .replace(/\s+/g, " ")
    .trim()
}

function looksLikeBrandName(name: string): boolean {
  if (name.length < 2 || name.length > MAX_BRAND_NAME_CHARS) return false
  if (ATTRIBUTE.test(name)) return false
  if (/₹|rs\.?\s*\d|\/\d|%\s*off|reviews?|spf\s*\d+/i.test(name) && !/[A-Z][a-z]+/.test(name)) return false
  if (/^\d/.test(name) || /rated\s+\d/i.test(name)) return false
  const words = name.split(" ")
  if (words.length > 6) return false
  return words.every((word) => /^[\p{Lu}\p{N}]/u.test(word) || /^(and|of|the|for)$/i.test(word))
}

function addCandidate(
  found: Map<string, BrandCandidate>,
  name: string,
  brands: readonly BrandSpec[],
  source: BrandCandidate["source"],
) {
  const cleaned = cleanName(name)
  if (!cleaned) return
  const known = knownName(cleaned, brands) ?? brands.find((brand) =>
    cleaned.toLowerCase().includes(brand.name.toLowerCase())
    || brand.aliases.some((alias) => cleaned.toLowerCase().includes(alias.toLowerCase())),
  )
  if (known) {
    found.set(known.name.toLowerCase(), { name: known.name, known: true, source: source === "known" ? "known" : source })
    return
  }
  if (!looksLikeBrandName(cleaned)) return
  const key = cleaned.toLowerCase()
  if (!found.has(key)) found.set(key, { name: cleaned, known: false, source })
}

/** Candidate brands from known mentions, numbered headings, headings and bold names. Nested bullets are ignored unless they are a known brand. */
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
  for (const match of answer.matchAll(NESTED_BULLET)) {
    const text = cleanName(match[1] ?? "")
    const known = knownName(text, brands)
    if (known) found.set(known.name.toLowerCase(), { name: known.name, known: true, source: "list" })
  }
  return [...found.values()].slice(0, MAX_BRANDS_PER_ANSWER)
}

export function isKnownBrand(name: string, brands: readonly BrandSpec[]): boolean {
  return knownName(name, brands) !== undefined
}

export function canonicalBrandName(name: string, brands: readonly BrandSpec[]): string {
  return knownName(name, brands)?.name ?? name.trim()
}
