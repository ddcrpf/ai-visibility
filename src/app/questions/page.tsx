import Link from "next/link"

import { CommonsFrame } from "@/components/commons/commons-frame"
import { allQuestions, featuredQuestion, renderQuestionText } from "@/server/commons/catalog"
import { commonsEnabled } from "@/server/commons/flag"
import { notFound } from "next/navigation"

export const dynamic = "force-dynamic"

export default function QuestionsPage() {
  if (!commonsEnabled()) notFound()
  const featured = featuredQuestion()
  return (
    <CommonsFrame>
      <p className="commons-kicker">Archive</p>
      <h1 className="commons-question">Every question stays open</h1>
      <p className="commons-lead">One question is featured each day. Older questions keep collecting answers.</p>
      <div className="commons-list">
        {allQuestions().map((question) => (
          <Link key={question.id} href={`/questions/${question.id}`}>
            {question.example ? <span className="commons-banner">Example data</span> : null}
            {question.id === featured.id ? <p className="commons-kicker">Today’s question</p> : null}
            <strong>{renderQuestionText(question)}</strong>
            {question.kind === "city-named" ? (
              <p className="commons-lead" style={{ margin: "8px 0 0", fontSize: 14 }}>City named in the question</p>
            ) : null}
          </Link>
        ))}
      </div>
    </CommonsFrame>
  )
}
