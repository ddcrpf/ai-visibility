import { connection } from "next/server"

import { ProductList } from "@/components/products/product-list"
import { getVisibilityReport } from "@/features/reporting/queries"
import { defaultReportFilters } from "@/features/reporting/search-params"
import { requireViewer, sampleReportEnabled } from "@/server/auth/session"
import { getWorkspaceSettings } from "@/server/settings/workspace-settings"

export default async function ProductsPage() {
  await connection()
  const identity = await requireViewer("/products")
  let brandName: string | null = null
  let namedScore: number | null = null
  let namedCount: { numerator: number; denominator: number } | null = null
  let sample = false
  if (identity) {
    try {
      const settings = await getWorkspaceSettings(identity)
      brandName = settings?.study?.brandName ?? null
      const report = await getVisibilityReport(defaultReportFilters, identity)
      namedScore = report?.namedScore ?? null
      namedCount = report?.namedCount ?? null
    } catch {
      brandName = null
    }
  } else if (sampleReportEnabled()) {
    const report = await getVisibilityReport(defaultReportFilters, identity)
    brandName = report?.brandName ?? null
    namedScore = report?.namedScore ?? null
    namedCount = report?.namedCount ?? null
    sample = Boolean(report?.sample)
  }
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Products</h1>
          <p className="mt-2 text-sm text-muted-foreground">Track individual product visibility beneath your parent brand.</p>
        </div>
      </div>
      <ProductList brandName={brandName} namedScore={namedScore} namedCount={namedCount} plan="starter" products={[]} sample={sample} />
    </div>
  )
}
