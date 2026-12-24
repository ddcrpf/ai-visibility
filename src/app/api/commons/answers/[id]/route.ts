import { NextResponse } from "next/server"

import { commonsOffResponse } from "@/server/commons/guard"
import { publicAnswerView } from "@/server/commons/public"
import { getStore } from "@/server/commons/store"

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const off = commonsOffResponse()
  if (off) return off
  const { id } = await context.params
  const store = await getStore()
  const row = await store.getPublic(id)
  if (!row) return NextResponse.json({ error: "No answer with that id." }, { status: 404 })
  const pool = await store.listPublic(row.evidenceType)
  return NextResponse.json(publicAnswerView(row, pool))
}
