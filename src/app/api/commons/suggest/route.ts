import { NextResponse } from "next/server"

import { brandsForQuestion, questionById } from "@/server/commons/catalog"
import { suggestBrands } from "@/server/commons/brands"
import { MAX_ANSWER_CHARS } from "@/server/commons/types"

export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as { questionId?: unknown; answerText?: unknown } | null
  const question = typeof body?.questionId === "string" ? questionById(body.questionId) : null
  if (!question) return NextResponse.json({ error: "Unknown question." }, { status: 400 })
  if (typeof body?.answerText !== "string") return NextResponse.json({ error: "Paste the answer text." }, { status: 400 })
  const answerText = body.answerText.trim()
  if (answerText.length > MAX_ANSWER_CHARS) return NextResponse.json({ error: "Answer is too long." }, { status: 400 })
  return NextResponse.json({ candidates: suggestBrands(answerText, brandsForQuestion(question.id)) })
}
