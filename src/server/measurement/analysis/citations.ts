export type NormalizedCitation = { url: string; domain: string }

function stripWww(host: string): string {
  const stripped = host.replace(/^www\./, "")
  return stripped.includes(".") ? stripped : host
}

function dropTrackingParams(search: string): string {
  const kept = search
    .replace(/^\?/, "")
    .split("&")
    .filter((segment) => segment && !segment.toLowerCase().startsWith("utm_"))
  return kept.length ? `?${kept.join("&")}` : ""
}

function parseWebUrl(raw: string): URL | null {
  let parsed: URL
  try {
    parsed = new URL(raw.trim())
  } catch {
    return null
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null
  return parsed.username || parsed.password ? null : parsed
}

/** The URL as stored on an observation: http(s) only, no credentials, utm_* tracking params removed. */
export function cleanCitationUrl(raw: string): string | null {
  const parsed = parseWebUrl(raw)
  if (!parsed) return null
  parsed.search = dropTrackingParams(parsed.search)
  return parsed.toString()
}

export function normalizeCitation(raw: string): NormalizedCitation | null {
  const parsed = parseWebUrl(raw)
  if (!parsed) return null

  const domain = stripWww(parsed.hostname.toLowerCase())
  if (!domain) return null

  parsed.hostname = domain
  parsed.hash = ""
  parsed.search = dropTrackingParams(parsed.search)
  return { url: parsed.toString(), domain }
}
