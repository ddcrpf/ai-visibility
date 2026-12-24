const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi

export function containsLink(text: string): boolean {
  return /https?:\/\/|www\./i.test(text)
}

function digitsOf(value: string): string {
  return value.replace(/\D/g, "")
}

/** Phone-like only when the shape is a real number, not a price, year, size or numbered list. */
export function looksLikePhone(text: string): boolean {
  return findPersonalDetails(text).phones.length > 0
}

export function findPersonalDetails(text: string): { emails: string[]; phones: string[] } {
  const emails = [...text.matchAll(EMAIL)].map((match) => match[0])
  const phones: string[] = []
  const candidates = [
    ...text.matchAll(/\+\d[\d\s().-]{8,18}\d/g),
    ...text.matchAll(/\(\d{2,5}\)\s*\d{3,5}[\s.-]\d{3,5}/g),
    ...text.matchAll(/(?<!\d)[6-9]\d{9}(?!\d)/g),
    ...text.matchAll(/(?<!\d)\d{5}[\s.-]\d{5}(?!\d)/g),
    ...text.matchAll(/(?<!\d)\d{3}[\s.-]\d{3}[\s.-]\d{4}(?!\d)/g),
  ]
  for (const match of candidates) {
    const raw = match[0]
    const digits = digitsOf(raw)
    if (digits.length < 10 || digits.length > 15) continue
    if (/^(19|20)\d{2}$/.test(digits)) continue
    if (!phones.includes(raw)) phones.push(raw)
  }
  return { emails, phones }
}

export function containsEmailOrPhone(text: string): boolean {
  const found = findPersonalDetails(text)
  return found.emails.length > 0 || found.phones.length > 0
}

export function normalizeAnswer(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim()
}

export function foldName(value: string): string {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "")
}

export function nameAppearsIn(answer: string, name: string, aliases: readonly string[] = []): boolean {
  const haystack = foldName(answer)
  return [name, ...aliases].some((term) => {
    const needle = foldName(term)
    return needle.length > 0 && haystack.includes(needle)
  })
}

export function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

/** Spreadsheet formula injection: prefix a cell that a spreadsheet would treat as a formula. */
export function csvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value)
  const guarded = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
  if (/[",\n\r]/.test(guarded)) return `"${guarded.replaceAll('"', '""')}"`
  return guarded
}

export function publicLabels(labels: { brands: { name: string; known: boolean; recommended: "yes" | "no"; topPick: boolean }[] } | null) {
  if (!labels) return null
  return labels.brands
    .filter((brand) => brand.known && brand.recommended === "yes")
    .map((brand) => ({ name: brand.name, recommended: brand.recommended, topPick: brand.topPick }))
}
