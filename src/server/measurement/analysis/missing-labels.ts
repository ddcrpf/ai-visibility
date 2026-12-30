export type LabelledWording = {
  city?: string
  wording: string
  decided: boolean
}

/** City and question wordings that were answered but have no decided label. */
export function wordingsMissingDecidedLabels(answers: readonly LabelledWording[]): string[] {
  const cells = new Map<string, { answers: number; decided: number }>()
  for (const answer of answers) {
    const key = `${answer.city ?? "all"}/${answer.wording}`
    const cell = cells.get(key) ?? { answers: 0, decided: 0 }
    cell.answers += 1
    if (answer.decided) cell.decided += 1
    cells.set(key, cell)
  }
  return [...cells].filter(([, cell]) => cell.answers > 0 && cell.decided === 0).map(([key]) => key)
}
