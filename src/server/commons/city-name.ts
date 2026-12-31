/** GeoNames occasionally stores a redirect note instead of a place name. */
export function usableCityName(name: string): boolean {
  const trimmed = name.trim()
  if (!trimmed) return false
  if (/https?:\/\//i.test(trimmed) || /www\./i.test(trimmed)) return false
  if (/DUPLICATE OF/i.test(trimmed)) return false
  return true
}
