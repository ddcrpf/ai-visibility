import { readFileSync } from "node:fs"
import { join } from "node:path"
import { notFound } from "next/navigation"

import { CommonsFrame } from "@/components/commons/commons-frame"
import { ContributeFlow } from "@/components/commons/contribute-flow"
import { questionById } from "@/server/commons/catalog"
import { cityHitById } from "@/server/commons/city-search"
import { commonsEnabled } from "@/server/commons/flag"

export const dynamic = "force-dynamic"

export default async function QuestionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ city?: string }> }) {
  const { id } = await params
  const { city } = await searchParams
  if (!commonsEnabled()) notFound()
  const question = questionById(id)
  if (!question) notFound()
  const samples = JSON.parse(readFileSync(join(process.cwd(), "data/commons/sample-answers.json"), "utf8")) as Record<string, string>
  return (
    <CommonsFrame>
      <p className="commons-kicker">Question</p>
      {question.example ? <p className="commons-banner">Example data</p> : null}
      {!question.example ? <p className="commons-lead">No answers yet. The first real submission will start this question.</p> : null}
      <ContributeFlow
        question={{ id: question.id, text: question.text, kind: question.kind, example: question.example }}
        sampleAnswer={question.example ? samples[question.id] ?? null : null}
        initialCity={city ? cityHitById(city) : null}
      />
    </CommonsFrame>
  )
}
