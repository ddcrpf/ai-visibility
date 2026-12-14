import { connection } from "next/server"

import { ProductList } from "@/components/products/product-list"
import { requireViewer } from "@/server/auth/session"

export default async function ProductsPage() {
  await connection()
  await requireViewer("/products")
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Products</h1>
          <p className="mt-2 text-sm text-muted-foreground">Track individual product visibility beneath your parent brand.</p>
        </div>
      </div>
      <ProductList plan="starter" products={[]} />
    </div>
  )
}
