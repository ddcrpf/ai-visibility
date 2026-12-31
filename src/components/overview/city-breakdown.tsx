import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { namedIn, recommendedIn } from "@/features/reporting/headline-copy"
import type { CitySummary } from "@/features/reporting/types"

export function CityBreakdown({ cities }: { cities?: CitySummary[] }) {
  if (!cities || cities.length === 0) return null

  return (
    <Card>
      <CardHeader>
        <CardTitle>Recommended by city</CardTitle>
        <CardDescription>
          Each city shows how many answers recommended the brand. Named is shown beside it.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {cities.map((city) => (
          <section aria-label={city.name} className="space-y-3 rounded-lg border p-4" key={city.id}>
            <div className="flex items-center justify-between gap-4">
              <h3 className="font-medium">{city.name}</h3>
              {city.recommended ? (
                <span className="font-semibold tabular-nums">
                  {recommendedIn(city.recommended.numerator, city.recommended.denominator)}
                </span>
              ) : (
                <Badge variant="secondary">Recommended: not measured yet</Badge>
              )}
            </div>
            {city.named && (
              <p className="text-sm text-muted-foreground">{namedIn(city.named.numerator, city.named.denominator)}</p>
            )}
            <p className="text-sm text-muted-foreground">Based on {city.answers} discovery answers.</p>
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
