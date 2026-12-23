import { parseCsv, quoteCsv } from "./hand-labels"

export const AGREEMENT_LABELS = ["named", "recommended", "condition", "top_pick", "warning", "paid"] as const
export type AgreementLabel = (typeof AGREEMENT_LABELS)[number]

export type LabelledAnswer = {
  rowId: string
  surface: string
  city: string
  question: string
  need: string
  brand: string
  answer: string
  judge: Partial<Record<AgreementLabel, string>>
  human?: Partial<Record<AgreementLabel, string>>
}

const HUMAN: Record<AgreementLabel, string> = {
  named: "human_named", recommended: "human_recommended", condition: "human_condition",
  top_pick: "human_top_pick", warning: "human_warning", paid: "human_paid",
}
const JUDGE: Record<AgreementLabel, string> = {
  named: "judge_named", recommended: "judge_recommended", condition: "judge_condition",
  top_pick: "judge_top_pick", warning: "judge_warning", paid: "judge_paid",
}

/** Human sheet. Judge labels are written beside it, not into it, so the labeller stays blind. */
export const EXPORT_COLUMNS = [
  "row_id", "surface", "city", "question", "need", "brand", "answer",
  ...AGREEMENT_LABELS.map((label) => HUMAN[label]),
]

export const JUDGE_SIDECAR_COLUMNS = ["row_id", ...AGREEMENT_LABELS.map((label) => JUDGE[label])]

/** Cohen's kappa for one label. Categories are whatever strings the two raters used. Null when undefined. */
export function cohensKappa(pairs: ReadonlyArray<readonly [string, string]>): number | null {
  const n = pairs.length
  if (n === 0) return null
  const agreed = pairs.filter(([left, right]) => left === right).length
  const observed = agreed / n
  const categories = [...new Set(pairs.flat())]
  let chance = 0
  for (const category of categories) {
    const left = pairs.filter(([value]) => value === category).length / n
    const right = pairs.filter(([, value]) => value === category).length / n
    chance += left * right
  }
  if (chance === 1) return null
  return (observed - chance) / (1 - chance)
}

export type LabelAgreement = { label: AgreementLabel; n: number; agreed: number; kappa: number | null }

export function agreementByLabel(rows: readonly LabelledAnswer[]): LabelAgreement[] {
  return AGREEMENT_LABELS.map((label) => {
    const pairs = rows.flatMap((row) => {
      const human = row.human?.[label]?.trim().toLowerCase()
      const judge = row.judge[label]?.trim().toLowerCase()
      return human && judge ? [[human, judge] as const] : []
    })
    const agreed = pairs.filter(([left, right]) => left === right).length
    return { label, n: pairs.length, agreed, kappa: cohensKappa(pairs) }
  })
}

function cell(row: LabelledAnswer, label: AgreementLabel, side: "judge" | "human"): string {
  const value = side === "judge" ? row.judge[label] : row.human?.[label]
  return value ?? ""
}

export function toLabellingCsv(rows: readonly LabelledAnswer[]): string {
  const lines = rows.map((row) => [
    row.rowId, row.surface, row.city, row.question, row.need, row.brand, row.answer,
    ...AGREEMENT_LABELS.map((label) => cell(row, label, "human")),
  ].map(quoteCsv).join(","))
  return [EXPORT_COLUMNS.join(","), ...lines].join("\r\n") + "\r\n"
}

/** Judge labels for the same rows, kept out of the human sheet until scoring. */
export function toJudgeSidecar(rows: readonly LabelledAnswer[]): string {
  const lines = rows.map((row) => [row.rowId, ...AGREEMENT_LABELS.map((label) => cell(row, label, "judge"))].map(quoteCsv).join(","))
  return [JUDGE_SIDECAR_COLUMNS.join(","), ...lines].join("\r\n") + "\r\n"
}

export function mergeJudgeSidecar(humanRows: readonly LabelledAnswer[], sidecarCsv: string): LabelledAnswer[] {
  const [header, ...body] = parseCsv(sidecarCsv)
  const idAt = header?.indexOf("row_id") ?? -1
  if (idAt < 0) throw new Error("The judge sidecar needs a row_id column")
  const byId = new Map(body.map((cells) => {
    const judge: Partial<Record<AgreementLabel, string>> = {}
    for (const label of AGREEMENT_LABELS) {
      const at = header?.indexOf(JUDGE[label]) ?? -1
      const value = at >= 0 ? cells[at]?.trim() : ""
      if (value) judge[label] = value
    }
    return [cells[idAt] ?? "", judge] as const
  }))
  return humanRows.map((row) => ({ ...row, judge: { ...row.judge, ...(byId.get(row.rowId) ?? {}) } }))
}

export function toLabellingJsonl(rows: readonly LabelledAnswer[]): string {
  return rows.map((row) => JSON.stringify(row)).join("\n") + (rows.length ? "\n" : "")
}

/** First N rows, stable order, for a human to label. Judge columns are filled; human columns are left blank. */
export function exportForLabelling(rows: readonly LabelledAnswer[], limit: number): LabelledAnswer[] {
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error("Export limit must be a positive integer")
  return rows.slice(0, limit).map((row) => ({ ...row, human: {} }))
}

function indexOf(header: string[], name: string): number {
  return header.indexOf(name)
}

/** Reads a filled sheet. Blank human cells are skipped for that label. */
export function readLabelledSheet(csv: string): LabelledAnswer[] {
  const [header, ...body] = parseCsv(csv)
  if (!header) throw new Error("The sheet is empty")
  const at = (name: string) => indexOf(header, name)
  if (at("row_id") < 0 || at("answer") < 0) throw new Error("The sheet needs row_id and answer columns")
  return body.map((cells) => {
    const judge: Partial<Record<AgreementLabel, string>> = {}
    const human: Partial<Record<AgreementLabel, string>> = {}
    for (const label of AGREEMENT_LABELS) {
      const judged = at(JUDGE[label]) >= 0 ? cells[at(JUDGE[label])]?.trim() : ""
      const owned = at(HUMAN[label]) >= 0 ? cells[at(HUMAN[label])]?.trim() : ""
      if (judged) judge[label] = judged
      if (owned) human[label] = owned
    }
    return {
      rowId: cells[at("row_id")] ?? "",
      surface: cells[at("surface")] ?? "",
      city: cells[at("city")] ?? "",
      question: cells[at("question")] ?? "",
      need: cells[at("need")] ?? "",
      brand: cells[at("brand")] ?? "",
      answer: cells[at("answer")] ?? "",
      judge, human,
    }
  })
}

