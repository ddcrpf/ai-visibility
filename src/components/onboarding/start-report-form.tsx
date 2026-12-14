"use client"

import { useMemo, useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { parseCompetitor, splitCompetitors } from "@/lib/competitor-entries"
import { CATEGORIES, GENERIC_CATEGORY_ID } from "@/lib/question-library/generate"

import { QuestionReview } from "./question-review"
import { toSubmission, useReviewedQuestions } from "./use-reviewed-questions"

const selectClass = "h-9 rounded-md border border-input bg-transparent px-3 text-sm"

type StartReportFormProps = {
  action: (formData: FormData) => void | Promise<void>
  submissionId: string
  market: string
  cities: ReadonlyArray<{ id: string; name: string }>
  defaultCityIds: readonly string[]
  targets: ReadonlyArray<{ key: string; enabled: boolean }>
  maxTasks: number
  maxQuestions: number
  message: string | null
}

function commaList(value: string): string[] {
  return value.split(",").map((part) => part.trim()).filter(Boolean)
}

function toggled(values: readonly string[], value: string, on: boolean): string[] {
  return on ? [...values, value] : values.filter((item) => item !== value)
}

function limitProblem(questionCount: number, discoveryCount: number, answers: number, props: StartReportFormProps): string | null {
  if (discoveryCount === 0) return "Select at least one question that does not name your brand; organic visibility is measured on those."
  if (questionCount > props.maxQuestions) return `Select at most ${props.maxQuestions} questions.`
  if (answers > props.maxTasks) return `Too many answers to collect: the limit is ${props.maxTasks}. Deselect questions or cities.`
  return null
}

export function StartReportForm(props: StartReportFormProps) {
  const [brand, setBrand] = useState("")
  const [competitors, setCompetitors] = useState("")
  const [categoryId, setCategoryId] = useState(CATEGORIES[0].id)
  const [categoryLabel, setCategoryLabel] = useState("")
  const [useCases, setUseCases] = useState("")
  const [audiences, setAudiences] = useState("")
  const [hinglish, setHinglish] = useState(false)
  const [cityIds, setCityIds] = useState<string[]>([...props.defaultCityIds])
  const [targetKeys, setTargetKeys] = useState<string[]>(props.targets.filter((t) => t.enabled).map((t) => t.key))

  const libraryInput = useMemo(() => ({
    categoryId, categoryLabel, brand, competitors: splitCompetitors(competitors).map((entry) => parseCompetitor(entry).name),
    useCases: commaList(useCases),
    audiences: commaList(audiences), hinglish,
  }), [categoryId, categoryLabel, brand, competitors, useCases, audiences, hinglish])
  const review = useReviewedQuestions(libraryInput)
  const submission = toSubmission(review.questions)
  const answers = submission.length * targetKeys.length * cityIds.length
  const discoveryCount = submission.filter((question) => question.kind === "discovery").length
  const problem = limitProblem(submission.length, discoveryCount, answers, props)

  return (
    <form action={props.action} className="grid gap-4">
      <input type="hidden" name="submissionId" value={props.submissionId} />
      <input type="hidden" name="market" value={props.market} />
      <input type="hidden" name="language" value="en" />
      <input type="hidden" name="questions" value={JSON.stringify(submission)} />
      <label className="grid gap-1.5 text-sm font-medium">
        Brand
        <Input name="brandName" required maxLength={300} value={brand} onChange={(event) => setBrand(event.target.value)} />
      </label>
      <label className="grid gap-1.5 text-sm font-medium">
        Other names AI may use for your brand (optional, comma separated, for example &quot;acmepharma&quot; for &quot;Acme Pharmacy&quot;)
        <Input name="brandAliases" />
      </label>
      <label className="grid gap-1.5 text-sm font-medium">
        Competitors (comma separated, up to 10; other names in brackets, for example &quot;Apollo 24|7 (Apollo Pharmacy)&quot;)
        <Input name="competitors" value={competitors} onChange={(event) => setCompetitors(event.target.value)} />
      </label>
      <label className="grid gap-1.5 text-sm font-medium sm:max-w-sm">
        Category
        <select className={selectClass} value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
          {CATEGORIES.map((category) => <option key={category.id} value={category.id}>{category.label}</option>)}
        </select>
      </label>
      {categoryId === GENERIC_CATEGORY_ID ? (
        <label className="grid gap-1.5 text-sm font-medium">
          What do you sell? (for example &quot;running shoes&quot;)
          <Input maxLength={80} value={categoryLabel} onChange={(event) => setCategoryLabel(event.target.value)} />
        </label>
      ) : null}
      <label className="grid gap-1.5 text-sm font-medium">
        Use cases (optional, comma separated, for example &quot;diabetes medicines&quot;)
        <Input value={useCases} onChange={(event) => setUseCases(event.target.value)} />
      </label>
      <label className="grid gap-1.5 text-sm font-medium">
        Audiences (optional, comma separated, for example &quot;senior citizens&quot;)
        <Input value={audiences} onChange={(event) => setAudiences(event.target.value)} />
      </label>
      <fieldset className="grid gap-2 text-sm">
        <legend className="mb-1 font-medium">Cities in India (each city adds one answer per question and assistant)</legend>
        <div className="grid gap-2 sm:grid-cols-4">
          {props.cities.map((city) => (
            <label key={city.id} className="flex items-center gap-2">
              <input
                type="checkbox" name="cities" value={city.id} checked={cityIds.includes(city.id)}
                onChange={(event) => setCityIds((current) => toggled(current, city.id, event.target.checked))}
              />
              {city.name}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="grid gap-2 text-sm">
        <legend className="mb-1 font-medium">Targets</legend>
        {props.targets.map((target) => (
          <label key={target.key} className="flex items-center gap-2">
            <input
              type="checkbox" name="targetKeys" value={target.key} disabled={!target.enabled} checked={targetKeys.includes(target.key)}
              onChange={(event) => setTargetKeys((current) => toggled(current, target.key, event.target.checked))}
            />
            {target.key}
            {target.enabled ? null : <span className="text-muted-foreground">unavailable: not configured</span>}
          </label>
        ))}
      </fieldset>
      <fieldset className="grid gap-3 text-sm">
        <legend className="mb-1 font-medium">Questions buyers ask</legend>
        <p className="text-muted-foreground">
          Questions with {"{city}"} are asked with each selected city&apos;s name. Deselect, edit or add questions before you start.
        </p>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={hinglish} onChange={(event) => setHinglish(event.target.checked)} />
          Also ask in Hinglish (for example &quot;Delhi mein sabse fast medicine delivery kaun karta hai?&quot;)
        </label>
        <QuestionReview questions={review.questions} onToggle={review.toggle} onEdit={review.edit} onAdd={review.add} />
      </fieldset>
      <p role="status" className="text-sm">
        {submission.length} questions x {targetKeys.length} assistants x {cityIds.length} cities = {answers} answers (limit {props.maxTasks})
      </p>
      {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : null}
      {props.message ? <p role="alert" className="text-sm text-destructive">{props.message}</p> : null}
      <Button type="submit" disabled={problem !== null}>Start report</Button>
    </form>
  )
}
