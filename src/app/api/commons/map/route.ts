import { NextResponse } from "next/server"

import { mapQuestion } from "@/server/commons/catalog"
import { commonsOffResponse } from "@/server/commons/guard"
import { loadMapPayload, publicMapJson } from "@/server/commons/map"
import { getStore } from "@/server/commons/store"

export async function GET(request: Request) {
  const off = commonsOffResponse()
  if (off) return off
  const questionId = new URL(request.url).searchParams.get("question")
  const payload = await loadMapPayload(await getStore(), mapQuestion(questionId))
  return new NextResponse(publicMapJson(payload), {
    headers: { "content-type": "application/json; charset=utf-8" },
  })
}
