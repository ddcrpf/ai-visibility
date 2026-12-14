/** Splits "A (a1, a2), B" on commas outside brackets; commas inside brackets separate a competitor's aliases. */
export function splitCompetitors(value: string): string[] {
  return value.split(/,(?![^(]*\))/).map((part) => part.trim()).filter(Boolean)
}

/** "Apollo 24|7 (Apollo Pharmacy, Apollo)" is the name "Apollo 24|7" with two aliases; text without brackets is a name. */
export function parseCompetitor(entry: string): { name: string; aliases: string[] } {
  const match = /^(.*?)\s*\(([^()]*)\)$/.exec(entry.trim())
  if (!match) return { name: entry.trim(), aliases: [] }
  return { name: match[1].trim(), aliases: match[2].split(",").map((alias) => alias.trim()).filter(Boolean) }
}
