import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { MeasurementFix } from "@/features/reporting/fixes"

export function FixesCard({ fixes }: { fixes: MeasurementFix[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>What to change</CardTitle>
        <CardDescription>Each item is a page to publish. The next run is how you know whether it worked.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {fixes.length === 0 ? (
          <p className="text-sm text-muted-foreground">This report has no lost question and no weak outcome to turn into a change.</p>
        ) : fixes.map((fix) => (
          <article key={fix.id} className="rounded-lg border p-4">
            <h3 className="font-medium break-words">{fix.title}</h3>
            <p className="mt-2 text-sm leading-relaxed break-words text-muted-foreground">{fix.detail}</p>
            <p className="mt-2 text-sm">{fix.rerun}</p>
          </article>
        ))}
      </CardContent>
    </Card>
  )
}
