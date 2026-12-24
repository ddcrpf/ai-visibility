import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { CitySummary } from "@/features/reporting/types"

export function CityBreakdown({ cities }: { cities?: CitySummary[] }) {
  if (!cities || cities.length === 0) return null

  return (
    <Card>
      <CardHeader>
        <CardTitle>Recommended by city</CardTitle>
        <CardDescription>
          Recommended is the headline when answers are labelled. Named is shown beside it. Each city is weighted equally.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {cities.map((city) => (
          <section aria-label={city.name} className="space-y-3 rounded-lg border p-4" key={city.id}>
            <div className="flex items-center justify-between gap-4">
              <h3 className="font-medium">{city.name}</h3>
              {city.recommended ? (
                <span className="font-semibold tabular-nums">
                  Recommended {city.recommended.answers < 20 ? `${city.recommended.answers} labelled` : city.recommended.score}
                </span>
              ) : (
                <Badge variant="secondary">Recommended: not measured yet</Badge>
              )}
            </div>
            {city.named && (
              <p className="text-sm text-muted-foreground">
                Named: {city.named.score === null ? "—" : city.named.answers < 20 ? `${Math.round((city.named.score / 100) * city.named.answers)} of ${city.named.answers}` : city.named.score} from {city.named.answers} discovery answers.
              </p>
            )}
            <p className="text-sm text-muted-foreground">Based on {city.answers} discovery answers.</p>
            {city.recommended && (
              <p className="text-sm">
                Recommended in {city.recommended.answers} labelled answers
                {city.recommended.range && ` (range ${city.recommended.range.low} to ${city.recommended.range.high})`}.
                The judge has not been checked against human labels.
              </p>
            )}
            <EvidenceList
              empty="No competitor named."
              items={city.competitors.map((entry) => `${entry.name} (${entry.coverage}%)`)}
              title="Competitors named"
            />
            <EvidenceList
              empty="No other business named."
              items={city.alsoRecommended.map((entry) => `${entry.name} (${entry.count})`)}
              title="Other businesses named"
            />
            <EvidenceList
              empty="No pages cited."
              items={city.domains.map((entry) => `${entry.domain} (${entry.count})`)}
              title="Most cited"
            />
          </section>
        ))}
      </CardContent>
    </Card>
  )
}

function EvidenceList({ title, items, empty }: { title: string; items: string[]; empty: string }) {
  return (
    <div className="text-sm">
      <p className="font-medium">{title}</p>
      <p className="text-muted-foreground">{items.length > 0 ? items.join(", ") : empty}</p>
    </div>
  )
}
