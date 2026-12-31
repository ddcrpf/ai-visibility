import { NextResponse } from "next/server"

import { searchCities } from "@/server/commons/city-search"
import { commonsOffResponse } from "@/server/commons/guard"
import { takeSearch } from "@/server/commons/rate-limit"
import { clientIp } from "@/server/commons/submit"

export async function GET(request: Request) {
  const off = commonsOffResponse()
  if (off) return off
  if (!takeSearch(clientIp(request))) {
    return NextResponse.json({ error: "Too many city searches. Try again tomorrow." }, { status: 429 })
  }
  const query = new URL(request.url).searchParams.get("q") ?? ""
  return NextResponse.json({ cities: searchCities(query) })
}
