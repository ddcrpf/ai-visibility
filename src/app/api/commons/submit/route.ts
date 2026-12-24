import { NextResponse } from "next/server"

import { takeSubmit } from "@/server/commons/rate-limit"
import { getStore } from "@/server/commons/store"
import { clientIp, submitAnswer } from "@/server/commons/submit"

export async function POST(request: Request) {
  if (!takeSubmit(clientIp(request))) {
    return NextResponse.json({ error: "Too many submissions from this network today." }, { status: 429 })
  }
  const body = await request.json().catch(() => null)
  const store = await getStore()
  const result = await submitAnswer(store, body)
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
  return NextResponse.json({
    id: result.id,
    held: result.held,
    holdMessage: result.holdMessage,
    example: result.example,
    deleteCode: result.deleteCode,
    comparison: result.comparison,
  })
}
