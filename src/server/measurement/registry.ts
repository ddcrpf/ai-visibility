import type {
  FrozenTarget,
  MeasurementTarget,
  UnavailableReason,
  UnavailableTarget,
} from "./contracts"

function ineligibility(target: MeasurementTarget, market: string, language: string): UnavailableReason | null {
  if (!target.enabled) return "disabled"
  if (!target.markets.includes(market)) return "unsupported-market"
  if (!target.languages.includes(language)) return "unsupported-language"
  return null
}

function freezeTarget(target: MeasurementTarget): FrozenTarget {
  return {
    ...target,
    markets: [...target.markets],
    languages: [...target.languages],
  }
}

export function resolveTargets(
  selection: "all" | readonly string[],
  registry: readonly MeasurementTarget[],
  market: string,
  language: string,
): { targets: FrozenTarget[]; unavailable: UnavailableTarget[] } {
  const byKey = new Map<string, MeasurementTarget>()
  for (const target of registry) {
    if (byKey.has(target.key)) throw new Error(`Duplicate target key: ${target.key}`)
    byKey.set(target.key, target)
  }

  const keys = selection === "all" ? [...byKey.keys()] : [...new Set(selection)]
  const targets: FrozenTarget[] = []
  const unavailable: UnavailableTarget[] = []

  for (const key of keys) {
    const target = byKey.get(key)
    const reason = target ? ineligibility(target, market, language) : "unknown-target"
    if (reason) {
      if (selection !== "all") unavailable.push({ key, reason })
      continue
    }
    if (target) targets.push(freezeTarget(target))
  }

  return { targets, unavailable }
}
