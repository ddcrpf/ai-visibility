import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import type { IntentResult } from "@/features/reporting/types"

export function WinLossCard({ intents }: { intents?: IntentResult[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Where you win and lose</CardTitle>
        <CardDescription>How often AI assistants name you for each kind of buyer question, and who they name when you are missing.</CardDescription>
      </CardHeader>
      <CardContent className="divide-y">
        {!intents && <EmptyNote description="This report was built before results were grouped by buyer intent. Run a new report to see them." />}
        {intents?.length === 0 && <EmptyNote description="None of this report's buyer questions carry a buyer intent." />}
        {intents?.map((intent) => <IntentRow intent={intent} key={intent.id} />)}
      </CardContent>
    </Card>
  )
}

function IntentRow({ intent }: { intent: IntentResult }) {
  const lost = intent.lostQuestion
  return (
    <section aria-label={`${intent.label}, ${intent.language}`} className="space-y-1.5 py-4 text-sm first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-medium">{intent.label}</h3>
          {intent.language === "Hinglish" && <Badge variant="secondary">Hinglish</Badge>}
        </div>
        <span className="tabular-nums">
          <span className="font-semibold">{intent.coverage === null ? "—" : `${intent.coverage}%`}</span>
          <span className="text-muted-foreground"> · named in {intent.included} of {intent.answers} answers</span>
        </span>
      </div>
      <p className="text-muted-foreground">
        Top competitor: {intent.topCompetitor ? `${intent.topCompetitor.name} (${intent.topCompetitor.count} answers)` : "none named"}
      </p>
      <p className="text-muted-foreground">
        {lost ? (
          <>
            Lost to a competitor in {intent.lostAnswers} {intent.lostAnswers === 1 ? "answer" : "answers"}, such as{" "}
            <q className="text-foreground">{lost.question}</q>
            {lost.namedInstead.length > 0 && ` (named instead: ${lost.namedInstead.join(", ")})`}
          </>
        ) : (
          "No question lost to a competitor."
        )}
      </p>
    </section>
  )
}

function EmptyNote({ description }: { description: string }) {
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyTitle>Not measured by buyer intent</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}
