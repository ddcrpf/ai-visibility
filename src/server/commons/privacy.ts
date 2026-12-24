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

function phoneSearchText(text: string): string {
  return text.replace(/https?:\/\/[^\s]+|www\.[^\s]+/gi, (url) => {
    if (/wa\.me\//i.test(url) || /whatsapp\.com\//i.test(url)) return url
    return " "
  })
}

export function findPersonalDetails(text: string): { emails: string[]; phones: string[] } {
  const emails = [...text.matchAll(EMAIL)].map((match) => match[0])
  const phones: string[] = []
  const searchable = phoneSearchText(text)
  const candidates = [
    ...searchable.matchAll(/\+\d[\d\s().-]{8,18}\d/g),
    ...searchable.matchAll(/\(\d{2,5}\)\s*\d{3,5}[\s.-]\d{3,5}/g),
    ...searchable.matchAll(/(?<!\d)[6-9]\d{9}(?!\d)/g),
    ...searchable.matchAll(/(?<!\d)\d{5}[\s.-]\d{5}(?!\d)/g),
    ...searchable.matchAll(/(?<!\d)\d{3}[\s.-]\d{3}[\s.-]\d{4}(?!\d)/g),
    ...searchable.matchAll(/(?<!\d)0\d{2,4}[\s.-]\d{3,4}[\s.-]\d{3,4}(?!\d)/g),
    ...searchable.matchAll(/(?<!\d)0\d{2,4}-\d{6,8}(?!\d)/g),
    ...searchable.matchAll(/(?<!\d)0\d{9,11}(?!\d)/g),
    ...searchable.matchAll(/tel:\+?[\d\s().-]{8,20}\d/gi),
    ...searchable.matchAll(/wa\.me\/\+?\d{10,15}/gi),
  ]
  for (const match of candidates) {
    const raw = match[0]
    const digits = digitsOf(raw)
    if (digits.length < 10 || digits.length > 15) continue
    if (/^(19|20)\d{2}$/.test(digits)) continue
    if (/^97[89]/.test(digits)) continue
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

const WORD_CHAR = "[\\p{L}\\p{N}\\p{M}]"

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/** Whole-word match. Folded substrings such as Lumen inside Lumenous do not count. */
export function nameAppearsIn(answer: string, name: string, aliases: readonly string[] = []): boolean {
  return [name, ...aliases].some((term) => {
    const needle = term.trim()
    if (!needle) return false
    const pattern = new RegExp(`(?<!${WORD_CHAR})${escapeRegExp(needle)}(?!${WORD_CHAR})`, "iu")
    return pattern.test(answer)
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
