import { NextResponse } from "next/server"

import { dictionaryText, toCsv, toJsonl } from "@/server/commons/export"
import { commonsOffResponse } from "@/server/commons/guard"
import { getStore } from "@/server/commons/store"
import { EVIDENCE_TYPES, type EvidenceType } from "@/server/commons/types"

export async function GET(request: Request) {
  const blocked = commonsOffResponse()
  if (blocked) return blocked
  const url = new URL(request.url)
  const evidence = url.searchParams.get("evidence")
  const format = url.searchParams.get("format") ?? "jsonl"
  if (url.searchParams.get("dictionary") === "1") {
    return new NextResponse(dictionaryText(), { headers: { "content-type": "text/plain; charset=utf-8" } })
  }
  if (!EVIDENCE_TYPES.includes(evidence as EvidenceType)) {
    return NextResponse.json({ error: "Use evidence=example, volunteer or api." }, { status: 400 })
  }
  const type = evidence as EvidenceType
  const off = commonsOffResponse()
  if (off) return off
  const store = await getStore()
  const rows = await store.listPublic(type)
  if (format === "csv") {
    return new NextResponse(toCsv(rows, type), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="answerledger-${type}.csv"`,
      },
    })
  }
  return new NextResponse(toJsonl(rows, type), {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "content-disposition": `attachment; filename="answerledger-${type}.jsonl"`,
    },
  })
}
