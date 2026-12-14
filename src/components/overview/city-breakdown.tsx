import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { CitySummary } from "@/features/reporting/types"

export function CityBreakdown({ cities }: { cities?: CitySummary[] }) {
  if (!cities || cities.length === 0) return null

  return (
    <Card>
      <CardHeader>
        <CardTitle>Visibility by city</CardTitle>
        <CardDescription>
          The overall score weights each city equally. Below it, what AI assistants told buyers in each city.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {cities.map((city) => (
          <section aria-label={city.name} className="space-y-3 rounded-lg border p-4" key={city.id}>
            <div className="flex items-center justify-between gap-4">
              <h3 className="font-medium">{city.name}</h3>
              {city.score === null ? (
                <Badge variant="secondary">No score</Badge>
              ) : (
                <span className="font-semibold tabular-nums">
                  {city.score}
                  {city.range && (
                    <span className="ml-2 text-sm font-normal text-muted-foreground">
                      likely {city.range.low} to {city.range.high}
                    </span>
                  )}
                </span>
              )}
            </div>
            {city.score !== null && (
              <div
                aria-label={`${city.name} visibility ${city.score} out of 100`}
                className="h-2.5 overflow-hidden rounded-full bg-muted"
                role="img"
              >
                <div className="h-full rounded-full bg-primary" style={{ width: `${city.score}%` }} />
              </div>
            )}
            <p className="text-sm text-muted-foreground">Based on {city.answers} discovery answers.</p>
            {city.recommended && (
              <p className="text-sm">
                Recommended in {city.recommended.score}% of {city.recommended.answers} labelled answers
                {city.recommended.range && ` (likely ${city.recommended.range.low} to ${city.recommended.range.high})`}.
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
