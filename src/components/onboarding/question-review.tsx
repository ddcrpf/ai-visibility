"use client"

import { useState } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { BUYER_INTENTS, type BuyerIntent, type GeneratedQuestion, INTENT_LABELS } from "@/lib/question-library/types"

type QuestionReviewProps = {
  questions: readonly GeneratedQuestion[]
  onToggle: (key: string, selected: boolean) => void
  onEdit: (key: string, text: string) => void
  onAdd: (intent: BuyerIntent, text: string) => void
}

function AddQuestion({ intent, onAdd }: { intent: BuyerIntent; onAdd: QuestionReviewProps["onAdd"] }) {
  const [draft, setDraft] = useState("")
  const add = () => {
    if (!draft.trim()) return
    onAdd(intent, draft.trim())
    setDraft("")
  }
  return (
    <div className="flex gap-2">
      <Input
        aria-label={`New ${INTENT_LABELS[intent].toLowerCase()} question`}
        placeholder="Add your own question"
        maxLength={300}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault()
            add()
          }
        }}
      />
      <Button type="button" variant="outline" onClick={add}>Add</Button>
    </div>
  )
}

function QuestionRow({ question, onToggle, onEdit }: { question: GeneratedQuestion } & Pick<QuestionReviewProps, "onToggle" | "onEdit">) {
  return (
    <li className="flex items-center gap-2">
      <input
        type="checkbox"
        aria-label={`Include: ${question.text}`}
        checked={question.selected}
        onChange={(event) => onToggle(question.key, event.target.checked)}
      />
      <Input
        aria-label={`Edit: ${question.text}`}
        maxLength={300}
        value={question.text}
        onChange={(event) => onEdit(question.key, event.target.value)}
        className={question.selected ? undefined : "text-muted-foreground"}
      />
      {question.language === "hi-Latn" ? <Badge variant="secondary">Hinglish</Badge> : null}
      {question.kind === "recognition" ? <Badge variant="outline">Names your brand</Badge> : null}
    </li>
  )
}

/** The generated questions grouped by buyer intent; the customer can deselect, edit or add before the report runs. */
export function QuestionReview({ questions, onToggle, onEdit, onAdd }: QuestionReviewProps) {
  return (
    <div className="grid gap-5">
      {BUYER_INTENTS.map((intent) => {
        const group = questions.filter((question) => question.intent === intent)
        const selected = group.filter((question) => question.selected).length
        return (
          <section key={intent} aria-label={INTENT_LABELS[intent]} className="grid gap-2">
            <h3 className="text-sm font-medium">
              {INTENT_LABELS[intent]} <span className="font-normal text-muted-foreground">({selected} of {group.length} selected)</span>
            </h3>
            {intent === "comparison" ? (
              <p className="text-xs text-muted-foreground">These name your brand, so they are scored separately and do not count toward organic visibility.</p>
            ) : null}
            <ul className="grid gap-2">
              {group.map((question) => <QuestionRow key={question.key} question={question} onToggle={onToggle} onEdit={onEdit} />)}
            </ul>
            <AddQuestion intent={intent} onAdd={onAdd} />
          </section>
        )
      })}
    </div>
  )
}
