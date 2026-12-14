import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import type { PositioningAnswer, PositioningSummary } from "@/features/reporting/types"
import { cn } from "@/lib/utils"

const ANSWERS_PER_GROUP = 4

const verdictStyles = {
  you: "bg-emerald-50 text-emerald-700",
  competitor: "bg-red-50 text-red-700",
  none: "",
}

export function PositioningCard({ positioning }: { positioning?: PositioningSummary }) {
  const answers = positioning?.groups.reduce((sum, group) => sum + group.answers.length, 0) ?? 0
  return (
    <Card>
      <CardHeader>
        <CardTitle>How AI describes you</CardTitle>
        <CardDescription>What AI assistants say when buyers ask about you directly or compare you with a competitor.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {!positioning && <EmptyNote description="This report was built before answers about your brand were analysed. Run a new report to see them." />}
        {positioning && answers === 0 && (
          <EmptyNote description="This report asked no comparison or brand questions. Include one when you start a report." />
        )}
        {positioning && answers > 0 && <Summary positioning={positioning} />}
        {positioning?.groups.map((group) => (
          <section aria-label={group.name ?? "All answers"} className="space-y-3" key={group.id}>
            {group.name && <h3 className="font-medium">{group.name}</h3>}
            {group.answers.slice(0, ANSWERS_PER_GROUP).map((answer) => <AnswerEvidence answer={answer} key={answer.id} />)}
            {group.answers.length > ANSWERS_PER_GROUP && (
              <p className="text-sm text-muted-foreground">{group.answers.length - ANSWERS_PER_GROUP} more answers not shown.</p>
            )}
          </section>
        ))}
      </CardContent>
    </Card>
  )
}

function Summary({ positioning }: { positioning: PositioningSummary }) {
  const { you, competitor, none } = positioning.verdicts
  return (
    <div className="space-y-1 text-sm">
      {you + competitor + none > 0 && (
        <p>
          Comparisons: leans to you in {you}, to a competitor in {competitor}, no clear verdict in {none}.
        </p>
      )}
      <PhraseList items={positioning.inYourFavour} title="Said in your favour" />
      <PhraseList items={positioning.againstYou} title="Said against you" />
    </div>
  )
}

function PhraseList({ title, items }: { title: string; items: PositioningSummary["inYourFavour"] }) {
  if (items.length === 0) return null
  return (
    <p className="text-muted-foreground">
      <span className="font-medium text-foreground">{title}:</span> {items.map((item) => `${item.phrase} (${item.count})`).join("; ")}
    </p>
  )
}

function verdictLabel(verdict: NonNullable<PositioningAnswer["verdict"]>): string {
  if (verdict.leaning === "none") return "No clear verdict"
  return verdict.leaning === "you" ? "Leans to you" : `Leans to ${verdict.name}`
}

function AnswerEvidence({ answer }: { answer: PositioningAnswer }) {
  return (
    <article className="space-y-2 rounded-lg border p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">{answer.surface}</Badge>
        {answer.verdict && (
          <Badge className={cn(verdictStyles[answer.verdict.leaning])} variant="secondary">{verdictLabel(answer.verdict)}</Badge>
        )}
      </div>
      <p className="font-medium">{answer.question}</p>
      {answer.verdict?.phrase && <p className="text-muted-foreground">Matched: <q>{answer.verdict.phrase}</q></p>}
      {answer.quotes.length === 0 && <p className="text-muted-foreground">Your brand is not named in the answer text.</p>}
      {answer.quotes.map((quote) => (
        <blockquote className="border-l-2 pl-3 text-muted-foreground" key={quote.text}>
          {quote.text}
          {quote.sources.map((source) => (
            <a className="ml-2 text-xs text-primary underline-offset-2 hover:underline" href={source.url} key={source.url} rel="noreferrer" target="_blank">
              {source.domain}
            </a>
          ))}
        </blockquote>
      ))}
    </article>
  )
}

function EmptyNote({ description }: { description: string }) {
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyTitle>No description evidence yet</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}
