import { NextResponse } from "next/server"

import { commonsOffResponse } from "@/server/commons/guard"
import { loadMapPayload, publicMapJson } from "@/server/commons/map"
import { getStore } from "@/server/commons/store"

export async function GET() {
  const off = commonsOffResponse()
  if (off) return off
  const payload = await loadMapPayload(await getStore())
  return new NextResponse(publicMapJson(payload), {
    headers: { "content-type": "application/json; charset=utf-8" },
  })
}
