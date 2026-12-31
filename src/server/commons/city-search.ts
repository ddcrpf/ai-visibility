import { cityLabel, loadCitiesFile } from "./catalog"
import type { CityRecord } from "./types"

export type CityHit = {
  id: string
  name: string
  country: string
  countryName: string
  admin1: string
  label: string
}

function fold(value: string): string {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
}

function toHit(city: CityRecord): CityHit {
  return {
    id: city.id,
    name: city.name,
    country: city.country,
    countryName: city.countryName,
    admin1: city.admin1,
    label: cityLabel(city),
  }
}

export function cityHitById(id: string): CityHit | null {
  const city = loadCitiesFile().cities.find((item) => item.id === id)
  return city ? toHit(city) : null
}

/** Prefix and substring search. The browser never receives the full city list. */
export function searchCities(query: string, limit = 8): CityHit[] {
  const needle = fold(query.trim())
  if (needle.length < 2) return []
  const cities = loadCitiesFile().cities
  const prefix: CityRecord[] = []
  const partial: CityRecord[] = []
  for (const city of cities) {
    const name = fold(city.name)
    const ascii = fold(city.ascii)
    const label = fold(`${city.name} ${city.admin1} ${city.countryName} ${city.country}`)
    if (name.startsWith(needle) || ascii.startsWith(needle)) prefix.push(city)
    else if (name.includes(needle) || ascii.includes(needle) || label.includes(needle)) partial.push(city)
  }
  const ranked = [...prefix, ...partial]
    .sort((a, b) => b.population - a.population || a.name.localeCompare(b.name))
    .slice(0, limit)
  return ranked.map(toHit)
}
