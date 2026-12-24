import { readFileSync } from "node:fs"
import { join } from "node:path"
import { notFound } from "next/navigation"

import { CommonsFrame } from "@/components/commons/commons-frame"
import { ContributeFlow } from "@/components/commons/contribute-flow"
import { questionById, renderQuestionText } from "@/server/commons/catalog"

export const dynamic = "force-dynamic"

export default async function QuestionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const question = questionById(id)
  if (!question) notFound()
  const samples = JSON.parse(readFileSync(join(process.cwd(), "data/commons/sample-answers.json"), "utf8")) as Record<string, string>
  return (
    <CommonsFrame>
      <p className="commons-kicker">{question.kind === "same-wording" ? "Same wording everywhere" : "City named in the question"}</p>
      {question.example ? <p className="commons-banner">Example data</p> : null}
      <h1 className="commons-question">{renderQuestionText(question)}</h1>
      {!question.example ? <p className="commons-lead">No answers yet. The first real submission will start this question.</p> : null}
      <ContributeFlow
        question={{ id: question.id, text: question.text, kind: question.kind, example: question.example }}
        sampleAnswer={question.example ? samples[question.id] ?? null : null}
      />
    </CommonsFrame>
  )
}
