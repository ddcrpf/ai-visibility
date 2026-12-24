import Link from "next/link"

import { CommonsFrame } from "@/components/commons/commons-frame"
import { allQuestions, featuredQuestion, renderQuestionText } from "@/server/commons/catalog"

export const dynamic = "force-dynamic"

export default function QuestionsPage() {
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
            {question.id === featured.id ? <p className="commons-kicker">Featured today</p> : null}
            <strong>{renderQuestionText(question)}</strong>
            <p className="commons-lead" style={{ margin: "8px 0 0", fontSize: 14 }}>
              {question.kind === "same-wording" ? "Same wording everywhere" : "City named in the question"}
            </p>
          </Link>
        ))}
      </div>
    </CommonsFrame>
  )
}
