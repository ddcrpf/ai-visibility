import { NextResponse } from "next/server"

import { commonsOffResponse } from "@/server/commons/guard"
import { takeSubmit } from "@/server/commons/rate-limit"
import { getStore } from "@/server/commons/store"
import { clientIp } from "@/server/commons/submit"
import { handleCommonsSubmit } from "@/server/commons/submit-handler"

export async function POST(request: Request) {
  const off = commonsOffResponse()
  if (off) return off
  if (!takeSubmit(clientIp(request))) {
    return NextResponse.json({ error: "Too many submissions from this network today." }, { status: 429 })
  }
  const body = await request.json().catch(() => null)
  try {
    const store = await getStore()
    const result = await handleCommonsSubmit(store, body)
    return NextResponse.json(result.body, { status: result.status })
  } catch {
    console.error("commons submit failed")
    return NextResponse.json({ error: "Could not submit." }, { status: 500 })
  }
}
