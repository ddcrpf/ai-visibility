/**
 * Rebuild data/commons/cities.json from a GeoNames cities15000 extract.
 * GeoNames is CC BY 4.0: https://creativecommons.org/licenses/by/4.0/
 * Credit: GeoNames geographical database, https://www.geonames.org/
 *
 * Usage:
 *   curl -fsSL -o /tmp/cities15000.zip https://download.geonames.org/export/dump/cities15000.zip
 *   curl -fsSL -o /tmp/admin1CodesASCII.txt https://download.geonames.org/export/dump/admin1CodesASCII.txt
 *   curl -fsSL -o /tmp/countryInfo.txt https://download.geonames.org/export/dump/countryInfo.txt
 *   unzip -o /tmp/cities15000.zip -d /tmp
 *   npx tsx scripts/build-commons-cities.ts /tmp/cities15000.txt /tmp/admin1CodesASCII.txt /tmp/countryInfo.txt
 */
import { readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"

import { usableCityName } from "../src/server/commons/city-name"

type CityRow = {
  id: string
  name: string
  ascii: string
  country: string
  countryName: string
  admin1: string
  lat: number
  lon: number
  population: number
}

function countryNames(text: string): Map<string, string> {
  const names = new Map<string, string>()
  for (const line of text.split("\n")) {
    if (!line || line.startsWith("#")) continue
    const cols = line.split("\t")
    if (cols[0] && cols[4]) names.set(cols[0], cols[4])
  }
  return names
}

function admin1Names(text: string): Map<string, string> {
  const names = new Map<string, string>()
  for (const line of text.split("\n")) {
    if (!line) continue
    const [code, name] = line.split("\t")
    if (code && name) names.set(code, name)
  }
  return names
}

function main(): void {
  const [citiesPath, adminPath, countryPath] = process.argv.slice(2)
  if (!citiesPath || !adminPath || !countryPath) {
    throw new Error("Usage: tsx scripts/build-commons-cities.ts cities15000.txt admin1CodesASCII.txt countryInfo.txt")
  }
  const countries = countryNames(readFileSync(countryPath, "utf8"))
  const admins = admin1Names(readFileSync(adminPath, "utf8"))
  const cities: CityRow[] = []
  for (const line of readFileSync(citiesPath, "utf8").split("\n")) {
    if (!line) continue
    const cols = line.split("\t")
    const id = cols[0]
    const name = cols[1]
    const ascii = cols[2] || name
    const lat = Number(cols[4])
    const lon = Number(cols[5])
    const country = cols[8]
    const adminCode = cols[10]
    const population = Number(cols[14] || 0)
    if (!id || !name || !country || !Number.isFinite(lat) || !Number.isFinite(lon)) continue
    if (!usableCityName(name) || !usableCityName(ascii || name)) continue
    cities.push({
      id,
      name,
      ascii,
      country,
      countryName: countries.get(country) ?? country,
      admin1: admins.get(`${country}.${adminCode}`) ?? "",
      lat,
      lon,
      population: Number.isFinite(population) ? population : 0,
    })
  }
  cities.sort((a, b) => b.population - a.population || a.name.localeCompare(b.name))
  const out = {
    version: "cities-v1",
    source: "GeoNames cities15000",
    licence: "CC BY 4.0",
    attribution: "GeoNames geographical database, https://www.geonames.org/ — CC BY 4.0, https://creativecommons.org/licenses/by/4.0/",
    note: "Adapted: kept id, names, country, first-level admin area, coordinates and population. Dropped alternate names and other GeoNames fields.",
    cities,
  }
  const dest = resolve("data/commons/cities.json")
  writeFileSync(dest, `${JSON.stringify(out)}\n`)
  process.stdout.write(`Wrote ${cities.length} cities to ${dest}\n`)
}

main()
