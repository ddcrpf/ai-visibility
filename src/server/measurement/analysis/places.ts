import { INDIA_CITIES } from "../cities"

/** A local business an answer linked to on Google Maps. city is a launch-list id when the link names one. */
export type Place = { name: string; city?: string }

const GOOGLE_HOST = /^(?:www\.|maps\.)?google\.(?:com|co\.in)$/u
const SHORT_MAP_HOSTS = new Set(["maps.app.goo.gl", "goo.gl"])
const COUNTRY = /^india$/iu
const MAX_NAME_LENGTH = 80

/** Spellings assistants use for launch-list cities besides the official name. */
const CITY_SPELLINGS: Record<string, string> = { bangalore: "bengaluru", "new delhi": "delhi", bombay: "mumbai", calcutta: "kolkata", madras: "chennai" }

function parse(raw: string): URL | null {
  try {
    return new URL(raw)
  } catch {
    return null
  }
}

/** Google Maps place, search and short links. They name a business, not a page that was read. */
export function isMapLink(raw: string): boolean {
  const url = parse(raw)
  if (!url) return false
  const host = url.hostname.toLowerCase()
  if (SHORT_MAP_HOSTS.has(host)) return host !== "goo.gl" || url.pathname.startsWith("/maps")
  return GOOGLE_HOST.test(host) && (host.startsWith("maps.") || url.pathname.startsWith("/maps"))
}

function decode(segment: string): string {
  try {
    return decodeURIComponent(segment.replace(/\+/gu, " "))
  } catch {
    return ""
  }
}

function queryOf(url: URL): string {
  const segments = url.pathname.split("/").filter(Boolean)
  const kind = segments.findIndex((segment) => segment === "search" || segment === "place")
  if (kind >= 0 && segments[kind + 1] && !segments[kind + 1].startsWith("@")) return decode(segments[kind + 1])
  return url.searchParams.get("q") ?? url.searchParams.get("query") ?? ""
}

export function cityIdOf(text: string): string | undefined {
  const key = text.trim().toLowerCase()
  return INDIA_CITIES.find((city) => city.name.toLowerCase() === key)?.id ?? CITY_SPELLINGS[key]
}

/** The named place in a Maps link: "Plazza, Bengaluru, India" becomes { name: "Plazza", city: "bengaluru" }. */
export function placeFromLink(raw: string): Place | null {
  const url = isMapLink(raw) ? parse(raw) : null
  if (!url) return null
  const parts = queryOf(url).split(",").map((part) => part.replace(/\s+/gu, " ").trim()).filter((part) => part && !COUNTRY.test(part))
  const name = parts[0]
  if (!name || name.length > MAX_NAME_LENGTH || cityIdOf(name)) return null
  const city = parts.slice(1).map(cityIdOf).find((id) => id !== undefined)
  return city === undefined ? { name } : { name, city }
}
