import { PackagePlus } from "lucide-react"

import { UpgradeState } from "@/components/states/upgrade-state"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

type Product = {
  id: string
  name: string
  visibility: number
  change: number
  surfaces: number
  lastRun: string
}

type ProductListProps = {
  products: Product[]
  plan: "starter" | "pro" | "agency" | "enterprise"
}

export function ProductList({ products, plan }: ProductListProps) {
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>Sample Brand</CardTitle>
          <CardDescription>Parent brand visibility report</CardDescription>
          <CardAction><Badge variant="secondary">67 visibility</Badge></CardAction>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">Your brand-level report remains active across 3 AI surfaces.</p>
          <Button size="sm" variant="outline">View brand report</Button>
        </CardContent>
      </Card>
      {plan === "starter" ? (
        <UpgradeState capability="Product tracking" plan="Pro" />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Tracked products</CardTitle>
            <CardDescription>Compare visibility across the products under this brand.</CardDescription>
            <CardAction><Button size="sm"><PackagePlus data-icon="inline-start" />Add product</Button></CardAction>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader><TableRow><TableHead>Product</TableHead><TableHead>Visibility</TableHead><TableHead>Movement</TableHead><TableHead>Surfaces</TableHead><TableHead>Last run</TableHead></TableRow></TableHeader>
              <TableBody>
                {products.map((product) => (
                  <TableRow key={product.id}><TableCell className="font-medium">{product.name}</TableCell><TableCell>{product.visibility}</TableCell><TableCell>{product.change > 0 ? "+" : ""}{product.change}</TableCell><TableCell>{product.surfaces}</TableCell><TableCell>{product.lastRun}</TableCell></TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
