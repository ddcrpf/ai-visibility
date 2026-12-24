import { NextResponse } from "next/server"

import { cardPng, parseCardSize } from "@/server/commons/cards"
import { commonsOffResponse } from "@/server/commons/guard"
import { getStore } from "@/server/commons/store"

/** Card numbers come from the stored answer. Query claims such as percent or brand are ignored. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const off = commonsOffResponse()
  if (off) return off
  const { id } = await context.params
  const url = new URL(request.url)
  const size = parseCardSize(url.searchParams.get("size"))
  if (!size) return NextResponse.json({ error: "Use size=landscape or size=portrait." }, { status: 400 })
  const store = await getStore()
  const row = await store.getPublic(id)
  if (!row) return NextResponse.json({ error: "No answer with that id." }, { status: 404 })
  const pool = await store.listPublic(row.evidenceType)
  const png = await cardPng(row, pool, size)
  return new NextResponse(new Uint8Array(png), {
    headers: {
      "content-type": "image/png",
      "cache-control": "no-store",
      "content-disposition": `attachment; filename="answerledger-${size}.png"`,
    },
  })
}
