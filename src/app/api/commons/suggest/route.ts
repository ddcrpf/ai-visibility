import { NextResponse } from "next/server"

import { commonsOffResponse } from "@/server/commons/guard"
import { handleCommonsSuggest } from "@/server/commons/submit-handler"

export async function POST(request: Request) {
  const off = commonsOffResponse()
  if (off) return off
  const body = await request.json().catch(() => null)
  const result = handleCommonsSuggest(body)
  return NextResponse.json(result.body, { status: result.status })
}
