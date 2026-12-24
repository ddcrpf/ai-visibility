import { NextResponse } from "next/server"

import { publicAnswerView } from "@/server/commons/public"
import { getStore } from "@/server/commons/store"

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  const store = await getStore()
  const row = await store.get(id)
  if (!row) return NextResponse.json({ error: "No answer with that id." }, { status: 404 })
  const pool = await store.list(row.evidenceType)
  return NextResponse.json(publicAnswerView(row, pool))
}
