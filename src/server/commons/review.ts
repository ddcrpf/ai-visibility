import { forgetApprovedBrand, rememberApprovedBrand } from "./approved-brands"
import { brandsForQuestion } from "./catalog"
import { foldName } from "./privacy"
import type { CommonsStore } from "./store"
import type { EvidenceType } from "./types"

async function rewriteName(store: CommonsStore, questionId: string, name: string, known: boolean): Promise<number> {
  const needle = foldName(name)
  let updated = 0
  for (const type of ["example", "volunteer", "api"] as EvidenceType[]) {
    const rows = await store.list(type)
    for (const row of rows) {
      if (row.questionId !== questionId || !row.labels) continue
      let changed = false
      const brands = row.labels.brands.map((brand) => {
        if (foldName(brand.name) !== needle) return brand
        changed = true
        const spec = brandsForQuestion(questionId).find((item) => foldName(item.name) === needle)
        return { ...brand, known, id: known ? spec?.id ?? brand.id ?? foldName(name) : brand.id }
      })
      if (!changed) continue
      await store.saveLabels(row.id, { ...row.labels, brands }, brands.some((brand) => !brand.known))
      updated += 1
    }
  }
  return updated
}

export async function approveBrandName(store: CommonsStore, questionId: string, name: string): Promise<number> {
  rememberApprovedBrand(questionId, name)
  await store.saveApprovedBrand?.(questionId, name)
  return rewriteName(store, questionId, name, true)
}

export async function rejectBrandName(store: CommonsStore, questionId: string, name: string): Promise<number> {
  forgetApprovedBrand(questionId, name)
  await store.deleteApprovedBrand?.(questionId, name)
  return rewriteName(store, questionId, name, false)
}
