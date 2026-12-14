import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { surfaceStanding } from "@/features/reporting/recommendation-status"
import type { SurfaceSummary } from "@/features/reporting/types"

function percent(value: number | null): string {
  return value === null ? "—" : `${value}%`
}

export function RecommendationStatus({ surfaces }: { surfaces: SurfaceSummary[] }) {
  const rows = surfaces.map(surfaceStanding)
  const labelled = rows.some((row) => row.recommended !== null)
  return (
    <Card>
      <CardHeader>
        <CardTitle>Recommended, named, or absent</CardTitle>
        <CardDescription>
          Named is the share of answers that mention you. Absent is the share that do not. Recommended is the share of labelled answers that tell the buyer to choose you, so it is not the remainder of the other two.
          {labelled ? "" : " This report has no recommendation labels yet."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="grid gap-3 md:hidden">
          {rows.map((row) => (
            <li key={row.id} className="rounded-lg border p-3 text-sm">
              <p className="font-medium">{row.label}</p>
              <p className="mt-1">Recommended: {row.recommended === null ? "Not labelled" : `${row.recommended}% of ${row.labelledAnswers} labelled`}</p>
              <p>Named: {percent(row.named)}</p>
              <p>Absent: {percent(row.absent)}</p>
            </li>
          ))}
        </ul>
        <table className="hidden w-full text-sm md:table">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="py-2 pr-4 font-medium">Surface</th>
              <th className="py-2 pr-4 font-medium">Recommended</th>
              <th className="py-2 pr-4 font-medium">Named</th>
              <th className="py-2 font-medium">Absent</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b last:border-0">
                <th className="py-3 pr-4 text-left font-medium">{row.label}</th>
                <td className="py-3 pr-4 tabular-nums">
                  {row.recommended === null ? "Not labelled" : `${row.recommended}% of ${row.labelledAnswers} labelled`}
                </td>
                <td className="py-3 pr-4 tabular-nums">{percent(row.named)}</td>
                <td className="py-3 tabular-nums">{percent(row.absent)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  )
}
