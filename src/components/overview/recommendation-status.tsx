import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { absentIn, namedIn, recommendedIn, recommendedTableCount } from "@/features/reporting/headline-copy"
import { surfaceStanding } from "@/features/reporting/recommendation-status"
import type { SurfaceSummary } from "@/features/reporting/types"

export function RecommendationStatus({ surfaces }: { surfaces: SurfaceSummary[] }) {
  const rows = surfaces.map(surfaceStanding)
  const labelled = rows.some((row) => row.recommendedNumerator !== null)
  return (
    <Card>
      <CardHeader>
        <CardTitle>Recommended, named, or absent</CardTitle>
        <CardDescription>
          Named is how many answers mention you. Absent is how many do not. Recommended is how many decided answers tell the buyer to choose you, so it is not the remainder of the other two.
          {labelled ? "" : " Recommended: not measured yet."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="grid gap-3 md:hidden">
          {rows.map((row) => (
            <li key={row.id} className="rounded-lg border p-3 text-sm">
              <p className="font-medium">{row.label}</p>
              <p className="mt-1">Recommended: {row.recommendedNumerator === null || row.labelledAnswers === null ? "Not labelled" : row.labelledAnswers === 0 ? recommendedTableCount(row.recommendedNumerator, row.labelledAnswers) : recommendedIn(row.recommendedNumerator, row.labelledAnswers).replace("Recommended in ", "")}</p>
              <p>Named: {row.namedNumerator === null || row.namedDenominator === null ? "—" : namedIn(row.namedNumerator, row.namedDenominator).replace("Named in ", "")}</p>
              <p>Absent: {row.namedNumerator === null || row.namedDenominator === null ? "—" : absentIn(row.namedNumerator, row.namedDenominator).replace("Absent in ", "")}</p>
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
                  {row.recommendedNumerator === null || row.labelledAnswers === null ? "Not labelled" : recommendedTableCount(row.recommendedNumerator, row.labelledAnswers)}
                </td>
                <td className="py-3 pr-4 tabular-nums">{row.namedNumerator === null || row.namedDenominator === null ? "—" : `${row.namedNumerator} of ${row.namedDenominator}`}</td>
                <td className="py-3 tabular-nums">{row.namedNumerator === null || row.namedDenominator === null ? "—" : `${row.namedDenominator - row.namedNumerator} of ${row.namedDenominator}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  )
}
