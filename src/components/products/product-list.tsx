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
  brandName?: string | null
  namedScore?: number | null
  namedCount?: { numerator: number; denominator: number } | null
  sample?: boolean
}

export function ProductList({ products, plan, brandName, namedScore, namedCount, sample = false }: ProductListProps) {
  const title = brandName?.trim() || "No brand yet"
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{sample ? "Sample report, not a measurement." : brandName ? "Parent brand visibility report" : "Start a report to measure a brand."}</CardDescription>
          <CardAction>
            <span className="flex items-center gap-2">
              {sample && <Badge variant="outline">Sample</Badge>}
              {namedCount ? (
                <Badge variant="secondary">{namedCount.numerator} of {namedCount.denominator} named</Badge>
              ) : namedScore !== null && namedScore !== undefined ? (
                <Badge variant="secondary">{namedScore} named</Badge>
              ) : null}
            </span>
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            {brandName
              ? "Your brand-level report stays available after a measurement run."
              : "No brand is stored in this workspace yet."}
          </p>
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
