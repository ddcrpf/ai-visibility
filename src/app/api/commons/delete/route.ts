import { NextResponse } from "next/server"

import { hashDeleteCode, normalizeDeleteCode } from "@/server/commons/delete-code"
import { commonsOffResponse } from "@/server/commons/guard"
import { takeDeleteAttempt } from "@/server/commons/rate-limit"
import { getStore } from "@/server/commons/store"
import { clientIp } from "@/server/commons/submit"

const GENERIC = "That code did not remove an answer. Check the code and try again."

export async function POST(request: Request) {
  const off = commonsOffResponse()
  if (off) return off
  if (!takeDeleteAttempt(clientIp(request))) {
    return NextResponse.json({ error: "Too many delete attempts. Try again tomorrow." }, { status: 429 })
  }
  const body = await request.json().catch(() => null) as { code?: unknown } | null
  if (typeof body?.code !== "string" || normalizeDeleteCode(body.code).length < 12) {
    return NextResponse.json({ error: GENERIC }, { status: 400 })
  }
  const store = await getStore()
  const row = await store.findByDeleteHash(hashDeleteCode(body.code))
  if (!row) return NextResponse.json({ error: GENERIC }, { status: 404 })
  await store.deleteById(row.id)
  return NextResponse.json({
    removed: true,
    note: "The answer and its labels are gone from the database, the totals and future downloads. Copies already downloaded cannot be recalled.",
  })
}
