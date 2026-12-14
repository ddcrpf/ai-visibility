/** Launch market. Reports measure what assistants tell buyers in specific Indian cities. */
export const INDIA_MARKET = "IN"
export const INDIA_TIMEZONE = "Asia/Kolkata"

export interface City {
  /** Stable identifier stored on tasks, observations and snapshots. */
  id: string
  name: string
  /** State or union territory, sent to providers as the location region. */
  region: string
}

/** Must match the city check on public.measurement_tasks and app_private.is_valid_study_definition. */
export const INDIA_CITIES: readonly City[] = Object.freeze([
  { id: "delhi", name: "Delhi", region: "Delhi" },
  { id: "mumbai", name: "Mumbai", region: "Maharashtra" },
  { id: "bengaluru", name: "Bengaluru", region: "Karnataka" },
  { id: "hyderabad", name: "Hyderabad", region: "Telangana" },
  { id: "chennai", name: "Chennai", region: "Tamil Nadu" },
  { id: "kolkata", name: "Kolkata", region: "West Bengal" },
  { id: "pune", name: "Pune", region: "Maharashtra" },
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

/** The approximate user location both web-search tools accept (same field names on OpenAI and Anthropic). */
export function approximateLocation(cityId: string) {
  const city = cityById(cityId)
  if (!city) throw new Error(`Unknown city: ${cityId}`)
  return { type: "approximate" as const, country: INDIA_MARKET, city: city.name, region: city.region, timezone: INDIA_TIMEZONE }
}
