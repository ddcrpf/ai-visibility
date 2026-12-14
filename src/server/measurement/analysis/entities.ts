/** v2 adds Google Maps places (no longer counted as cited domains) and discovered competitor names. */
export const EXTRACTION_VERSION = "entities-v2"

export type EntitySpec = {
  id: string
  name: string
  aliases: readonly string[]
}

export type EntityMention = {
  entityId: string
  firstIndex: number
  count: number
}

type Candidate = { entityId: string; start: number; end: number; order: number }

const WORD_CHAR = "[\\p{L}\\p{N}\\p{M}]"

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function termsOf(entity: EntitySpec): string[] {
  return [entity.name, ...entity.aliases].map((t) => t.trim()).filter(Boolean)
}

function collectCandidates(
  text: string,
  entities: readonly EntitySpec[],
): Candidate[] {
  const candidates: Candidate[] = []
  entities.forEach((entity, order) => {
    for (const term of termsOf(entity)) {
      const pattern = new RegExp(
        `(?<!${WORD_CHAR})${escapeRegExp(term)}(?!${WORD_CHAR})`,
        "giu",
      )
      for (const match of text.matchAll(pattern)) {
        const start = match.index ?? 0
        candidates.push({
          entityId: entity.id,
          start,
          end: start + match[0].length,
          order,
        })
      }
    }
  })
  return candidates
}

function byPriority(a: Candidate, b: Candidate): number {
  return b.end - b.start - (a.end - a.start) || a.order - b.order || a.start - b.start
}

function resolveOverlaps(candidates: Candidate[]): Candidate[] {
  const kept: Candidate[] = []
  for (const candidate of [...candidates].sort(byPriority)) {
    const overlaps = kept.some((k) => candidate.start < k.end && k.start < candidate.end)
    if (!overlaps) kept.push(candidate)
  }
  return kept
}

export function findMentions(
  text: string,
  entities: readonly EntitySpec[],
): EntityMention[] {
  const mentions = new Map<string, EntityMention>()
  for (const { entityId, start } of resolveOverlaps(collectCandidates(text, entities))) {
    const existing = mentions.get(entityId)
    if (existing) {
      existing.count += 1
      existing.firstIndex = Math.min(existing.firstIndex, start)
    } else {
      mentions.set(entityId, { entityId, firstIndex: start, count: 1 })
    }
  }
  return [...mentions.values()].sort((a, b) => a.firstIndex - b.firstIndex)
}
