import { foldName } from "./privacy"
import type { BrandSpec } from "./types"

const approved = new Map<string, Map<string, BrandSpec>>()

export function rememberApprovedBrand(questionId: string, name: string): BrandSpec {
  const spec = { id: foldName(name) || "approved", name: name.trim(), aliases: [] as string[] }
  const bucket = approved.get(questionId) ?? new Map<string, BrandSpec>()
  bucket.set(foldName(name), spec)
  approved.set(questionId, bucket)
  return spec
}

export function forgetApprovedBrand(questionId: string, name: string): void {
  approved.get(questionId)?.delete(foldName(name))
}

export function approvedBrandsForQuestion(questionId: string): BrandSpec[] {
  return [...(approved.get(questionId)?.values() ?? [])]
}

export function resetApprovedBrandsForTests(): void {
  approved.clear()
}

export function loadApprovedBrands(rows: readonly { questionId: string; name: string }[]): void {
  approved.clear()
  for (const row of rows) rememberApprovedBrand(row.questionId, row.name)
}
