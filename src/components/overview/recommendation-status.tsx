import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { surfaceStanding } from "@/features/reporting/recommendation-status"
import type { SurfaceSummary } from "@/features/reporting/types"

function percent(value: number | null, answers?: number | null): string {
  if (value === null) return "—"
  if (answers !== undefined && answers !== null && answers < 20) return `${Math.round((value / 100) * answers)} of ${answers}`
  return `${value}%`
}

export function RecommendationStatus({ surfaces }: { surfaces: SurfaceSummary[] }) {
  const rows = surfaces.map(surfaceStanding)
  const labelled = rows.some((row) => row.recommended !== null)
  return (
    <Card>
      <CardHeader>
        <CardTitle>Recommended, named, or absent</CardTitle>
        <CardDescription>
          Named is the share of answers that mention you. Absent is the share that do not. Recommended is the need-weighted share of labelled answers that tell the buyer to choose you, so it is not the remainder of the other two.
          {labelled ? " The judge has not been checked against human labels." : " Recommended: not measured yet. Turn the judge on with APP_JUDGE_ENABLED=true and ANTHROPIC_API_KEY. That makes paid calls."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="grid gap-3 md:hidden">
          {rows.map((row) => (
            <li key={row.id} className="rounded-lg border p-3 text-sm">
              <p className="font-medium">{row.label}</p>
              <p className="mt-1">Recommended: {row.recommended === null ? "Not labelled" : `${row.labelledAnswers !== null && row.labelledAnswers < 20 ? `${Math.round((row.recommended / 100) * row.labelledAnswers)} of ${row.labelledAnswers}` : `${row.recommended}% of ${row.labelledAnswers}`} labelled`}</p>
              <p>Named: {percent(row.named, surfaces.find((surface) => surface.id === row.id)?.named?.answers)}</p>
              <p>Absent: {percent(row.absent, surfaces.find((surface) => surface.id === row.id)?.named?.answers)}</p>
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
                  {row.recommended === null ? "Not labelled" : `${row.labelledAnswers !== null && row.labelledAnswers < 20 ? `${Math.round((row.recommended / 100) * row.labelledAnswers)} of ${row.labelledAnswers}` : `${row.recommended}% of ${row.labelledAnswers}`} labelled`}
                </td>
                <td className="py-3 pr-4 tabular-nums">{percent(row.named, surfaces.find((surface) => surface.id === row.id)?.named?.answers)}</td>
                <td className="py-3 tabular-nums">{percent(row.absent, surfaces.find((surface) => surface.id === row.id)?.named?.answers)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  )
}
