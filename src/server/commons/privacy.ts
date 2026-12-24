const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i
const PHONE = /(?:\+?\d[\d\s().-]{7,}\d)/
const LINK = /https?:\/\/|www\./i

export function containsLink(text: string): boolean {
  return LINK.test(text)
}

export function containsEmailOrPhone(text: string): boolean {
  return EMAIL.test(text) || PHONE.test(text)
}

export function normalizeAnswer(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim()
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
