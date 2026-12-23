/** Launch market. Reports measure what assistants tell buyers in specific Indian cities. */
export const INDIA_MARKET = "IN"
export const INDIA_TIMEZONE = "Asia/Kolkata"

export interface City {
  /** Stable identifier stored on tasks, observations and snapshots. */
  id: string
  name: string
  /** State or union territory, sent to providers as the location region. */
  region: string
  /** City-centre WGS84, for collectors that take a point (Gemini grounding) rather than a name. */
  latitude: number
  longitude: number
}

/** Must match the city check on public.measurement_tasks and app_private.is_valid_study_definition. */
export const INDIA_CITIES: readonly City[] = Object.freeze([
  { id: "delhi", name: "Delhi", region: "Delhi", latitude: 28.6139, longitude: 77.209 },
  { id: "mumbai", name: "Mumbai", region: "Maharashtra", latitude: 19.076, longitude: 72.8777 },
  { id: "bengaluru", name: "Bengaluru", region: "Karnataka", latitude: 12.9716, longitude: 77.5946 },
  { id: "hyderabad", name: "Hyderabad", region: "Telangana", latitude: 17.385, longitude: 78.4867 },
  { id: "chennai", name: "Chennai", region: "Tamil Nadu", latitude: 13.0827, longitude: 80.2707 },
  { id: "kolkata", name: "Kolkata", region: "West Bengal", latitude: 22.5726, longitude: 88.3639 },
  { id: "pune", name: "Pune", region: "Maharashtra", latitude: 18.5204, longitude: 73.8567 },
])

export const DEFAULT_CITY_IDS: readonly string[] = Object.freeze(["delhi", "mumbai", "bengaluru"])
export const MAX_CITIES = INDIA_CITIES.length

export function cityById(id: string): City | null {
  return INDIA_CITIES.find((city) => city.id === id) ?? null
}

/** True for 1..MAX_CITIES distinct launch-list city ids. */
export function isValidCitySelection(ids: readonly unknown[]): ids is string[] {
  return ids.length >= 1 && ids.length <= MAX_CITIES && new Set(ids).size === ids.length
    && ids.every((id) => typeof id === "string" && cityById(id) !== null)
}

/**
 * The location sent for a question asked without a city: the country alone. Without it the APIs answer for a US
 * buyer (dollar prices, US shops; seen 2026-11-16), which is not what a user in the market would get.
 */
export function countryLocation(market: string) {
  return { type: "approximate" as const, country: market }
}

/** Google's canonical place string ("Chennai,Tamil Nadu,India"; "Delhi,India"). */
export function canonicalPlace(cityId: string): string {
  const city = cityById(cityId)
  if (!city) throw new Error(`Unknown city: ${cityId}`)
  return city.name === city.region ? `${city.name},India` : `${city.name},${city.region},India`
}

/** The approximate user location both web-search tools accept (same field names on OpenAI and Anthropic). */
export function approximateLocation(cityId: string) {
  const city = cityById(cityId)
  if (!city) throw new Error(`Unknown city: ${cityId}`)
  return { type: "approximate" as const, country: INDIA_MARKET, city: city.name, region: city.region, timezone: INDIA_TIMEZONE }
}
