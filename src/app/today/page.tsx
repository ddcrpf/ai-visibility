import { readFileSync } from "node:fs"
import { join } from "node:path"

import { CommonsFrame } from "@/components/commons/commons-frame"
import { ContributeFlow } from "@/components/commons/contribute-flow"
import { featuredQuestion } from "@/server/commons/catalog"
import { commonsEnabled } from "@/server/commons/flag"
import { notFound } from "next/navigation"

export const dynamic = "force-dynamic"

export default function TodayPage() {
  if (!commonsEnabled()) notFound()
  const question = featuredQuestion()
  const samples = JSON.parse(readFileSync(join(process.cwd(), "data/commons/sample-answers.json"), "utf8")) as Record<string, string>
  return (
    <CommonsFrame>
      <p className="commons-kicker">Today’s question</p>
      {question.example ? <p className="commons-banner">Example data</p> : null}
      <p className="commons-lead">
        Everyone gets the same featured question. Ask it in your own ChatGPT, Claude or Gemini, then choose whether to share the answer.
        {question.kind === "same-wording"
          ? " This question uses the same wording in every city, so later results can show how recommendations differ by city."
          : " This question names the city, so each city is its own story."}
      </p>
      <ContributeFlow
        question={{ id: question.id, text: question.text, kind: question.kind, example: question.example }}
        sampleAnswer={question.example ? samples[question.id] ?? null : null}
      />
    </CommonsFrame>
  )
}
