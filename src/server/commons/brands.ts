import { findMentions, type EntitySpec } from "../measurement/analysis/entities"
import { findDiscoveredNames } from "../measurement/analysis/discovered-names"
import type { BrandSpec } from "./types"
import { MAX_BRAND_NAME_CHARS, MAX_BRANDS_PER_ANSWER } from "./types"

export type BrandCandidate = {
  name: string
  known: boolean
  source: "known" | "heading" | "bold" | "list" | "added"
}

const HEADING = /^\s{0,3}#{1,6}\s+(.+)$/gmu

function entitiesOf(brands: readonly BrandSpec[]): EntitySpec[] {
  return brands.map((brand) => ({ id: brand.id, name: brand.name, aliases: brand.aliases }))
}

function headingNames(answer: string): string[] {
  return [...answer.matchAll(HEADING)].map((match) => match[1].replace(/[*_`]/g, "").trim()).filter(Boolean)
}

function knownName(name: string, brands: readonly BrandSpec[]): BrandSpec | undefined {
  const needle = name.trim().toLowerCase()
  return brands.find((brand) =>
    brand.name.toLowerCase() === needle || brand.aliases.some((alias) => alias.toLowerCase() === needle),
  )
}

/** Candidate brands from the known list plus headings, bold text and list items. Local rules only. */
export function suggestBrands(answer: string, brands: readonly BrandSpec[]): BrandCandidate[] {
  const found = new Map<string, BrandCandidate>()
  const configured = entitiesOf(brands)
  for (const mention of findMentions(answer, configured)) {
    const brand = brands.find((item) => item.id === mention.entityId)
    if (!brand) continue
    found.set(brand.name.toLowerCase(), { name: brand.name, known: true, source: "known" })
  }
  for (const heading of headingNames(answer)) {
    const known = knownName(heading, brands)
    if (known) found.set(known.name.toLowerCase(), { name: known.name, known: true, source: "heading" })
  }
  for (const name of findDiscoveredNames(answer, [], configured)) {
    const known = knownName(name, brands)
    if (known) {
      found.set(known.name.toLowerCase(), { name: known.name, known: true, source: "bold" })
      continue
    }
    if (name.length > MAX_BRAND_NAME_CHARS) continue
    const key = name.toLowerCase()
    if (!found.has(key)) found.set(key, { name, known: false, source: "list" })
  }
  return [...found.values()].slice(0, MAX_BRANDS_PER_ANSWER)
}

export function isKnownBrand(name: string, brands: readonly BrandSpec[]): boolean {
  return knownName(name, brands) !== undefined
}

export function canonicalBrandName(name: string, brands: readonly BrandSpec[]): string {
  return knownName(name, brands)?.name ?? name.trim()
}
