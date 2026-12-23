import { strictOutcome, type Outcome } from "./recommendation-judge"
import { wilsonRange, type RateRange } from "./scoring-metrics"

/** One brand in one answer, as the owner sees it in the sheet. The judge's label is kept apart so labelling is blind. */
export type HandLabelRow = {
  rowId: string; surface: string; city: string; question: string
  /** The need's constraints from its card; the labeller needs them to judge whether a recommendation fits. */
  need: string
  brand: string; answer: string
}

export const HAND_LABEL_COLUMNS = [
  "row_id", "surface", "city", "question", "need", "brand", "answer",
  "human_recommended", "human_condition", "human_named", "human_top_pick", "human_warning", "notes",
] as const

/** Quote a CSV cell and neutralize spreadsheet formulas so an exported answer cannot execute. */
export function quoteCsv(value: string): string {
  const trimmed = value.replace(/^\s+/, "")
  const formula = /^[=+\-@]/.test(trimmed) || value.startsWith("\t") || value.startsWith("\r")
  const safe = formula ? `'${value}` : value
  return `"${safe.replaceAll('"', '""')}"`
}

export function toCsv(rows: readonly HandLabelRow[]): string {
  const lines = rows.map((row) => [row.rowId, row.surface, row.city, row.question, row.need, row.brand, row.answer, "", "", "", "", "", ""].map(quoteCsv).join(","))
  return [HAND_LABEL_COLUMNS.join(","), ...lines].join("\r\n") + "\r\n"
}

/** RFC 4180 parsing: quoted fields may hold commas, line breaks and doubled quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ""
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { field += '"'; index += 1 }
      else if (char === '"') quoted = false
      else field += char
    } else if (char === '"') quoted = true
    else if (char === ",") { row.push(field); field = "" }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index += 1
      row.push(field); field = ""
      rows.push(row); row = []
    } else field += char
  }
  if (field !== "" || row.length > 0) { row.push(field); rows.push(row) }
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ""))
}

/**
 * The owner's headline label per row id, by the same rule as the judge's (strictOutcome): "yes" only when the
 * recommendation fits. human_condition may be blank, which means it fits. Rows with a blank or unrecognised
 * human_recommended are skipped as not yet labelled.
 */
export function readHumanRecommended(csv: string): Map<string, Outcome> {
  const [header, ...rows] = parseCsv(csv)
  const id = header?.indexOf("row_id") ?? -1
  const recommended = header?.indexOf("human_recommended") ?? -1
  if (id < 0 || recommended < 0) throw new Error("The sheet needs row_id and human_recommended columns")
  const condition = header?.indexOf("human_condition") ?? -1
  const labels = new Map<string, Outcome>()
  for (const row of rows) {
    const value = (row[recommended] ?? "").trim().toLowerCase()
    const fit = (row[condition] ?? "").trim().toLowerCase()
    if (value === "yes" || value === "no" || value === "unclear") labels.set(row[id], strictOutcome({ recommended: value, condition: fit || undefined }))
  }
  return labels
}

export type Agreement = {
  compared: number
  truePositive: number; falsePositive: number; falseNegative: number; trueNegative: number
  /** Rows where the owner or the judge said "unclear"; left out of the rates. */
  unclear: number
  /** Of answers the owner says do not recommend the brand, the share the judge wrongly marked recommended. */
  falsePositiveRate: number | null; falsePositiveRange: RateRange | null
  /** Of answers the owner says recommend the brand, the share the judge caught. */
  sensitivity: number | null; sensitivityRange: RateRange | null
  passes: boolean
}

/** The pilot gate: at most 3 wrong "recommended" per 100 non-recommending answers, and at least 9 of 10 caught. */
export const MAX_FALSE_POSITIVE_RATE = 0.03
export const MIN_SENSITIVITY = 0.9

export function agreement(human: ReadonlyMap<string, string>, judge: Readonly<Record<string, string>>): Agreement {
  const counts = { truePositive: 0, falsePositive: 0, falseNegative: 0, trueNegative: 0, unclear: 0 }
  for (const [rowId, humanLabel] of human) {
    const judgeLabel = judge[rowId]
    if (judgeLabel === undefined) continue
    if (humanLabel === "unclear" || judgeLabel === "unclear") counts.unclear += 1
    else if (humanLabel === "yes") counts[judgeLabel === "yes" ? "truePositive" : "falseNegative"] += 1
    else counts[judgeLabel === "yes" ? "falsePositive" : "trueNegative"] += 1
  }
  const negatives = counts.falsePositive + counts.trueNegative
  const positives = counts.truePositive + counts.falseNegative
  const rate = (numerator: number, denominator: number) => (denominator === 0 ? null : numerator / denominator)
  const range = (numerator: number, denominator: number) => wilsonRange({ numerator, denominator, value: null })
  const falsePositiveRate = rate(counts.falsePositive, negatives)
  const sensitivity = rate(counts.truePositive, positives)
  return {
    ...counts, compared: negatives + positives + counts.unclear,
    falsePositiveRate, falsePositiveRange: range(counts.falsePositive, negatives),
    sensitivity, sensitivityRange: range(counts.truePositive, positives),
    passes: falsePositiveRate !== null && sensitivity !== null && falsePositiveRate <= MAX_FALSE_POSITIVE_RATE && sensitivity >= MIN_SENSITIVITY,
  }
}

/**
 * A blind repeat sheet: `count` rows the owner already labelled, chosen by a hash of the row id so the choice cannot
 * follow the labels, with every human column empty again. Labelled a week later, it shows how consistent the one
 * labeller is with themselves (pilot plan: "he re-labels 50 answers blind a week later").
 */
export function relabelSheet(labelledCsv: string, count: number, hash: (value: string) => string): string {
  const [header, ...rows] = parseCsv(labelledCsv)
  const at = (name: string) => header?.indexOf(name) ?? -1
  if (at("row_id") < 0 || at("answer") < 0) throw new Error("The sheet needs the columns written by the export")
  const labelled = readHumanRecommended(labelledCsv)
  const picked = rows.filter((row) => labelled.has(row[at("row_id")]))
    .sort((a, b) => hash(`relabel:${a[at("row_id")]}`).localeCompare(hash(`relabel:${b[at("row_id")]}`)))
    .slice(0, count)
  return toCsv(picked.map((row) => ({
    rowId: row[at("row_id")], surface: row[at("surface")], city: row[at("city")], question: row[at("question")],
    need: row[at("need")] ?? "", brand: row[at("brand")], answer: row[at("answer")],
  })))
}

export type SelfAgreement = {
  /** Rows labelled both times. */
  compared: number
  /** Rows "unclear" either time; left out of the rates. */
  unclear: number
  same: number
  /** Share of decided rows given the same headline label both times. */
  rate: number | null
  /**
   * Agreement beyond what two labellings would share by chance (Cohen's kappa). Most rows are "no", so the raw rate
   * looks high even for a careless labeller; kappa does not.
   */
  kappa: number | null
}

export function selfAgreement(first: ReadonlyMap<string, string>, second: ReadonlyMap<string, string>): SelfAgreement {
  let unclear = 0
  const pairs: Array<[string, string]> = []
  for (const [rowId, label] of second) {
    const earlier = first.get(rowId)
    if (earlier === undefined) continue
    if (earlier === "unclear" || label === "unclear") unclear += 1
    else pairs.push([earlier, label])
  }
  const same = pairs.filter(([a, b]) => a === b).length
  const n = pairs.length
  if (n === 0) return { compared: unclear, unclear, same: 0, rate: null, kappa: null }
  const yes = (index: 0 | 1) => pairs.filter((pair) => pair[index] === "yes").length / n
  const chance = yes(0) * yes(1) + (1 - yes(0)) * (1 - yes(1))
  const rate = same / n
  return { compared: n + unclear, unclear, same, rate, kappa: chance === 1 ? null : (rate - chance) / (1 - chance) }
}
