import { NextResponse } from "next/server"

import { commonsEnabled } from "./flag"

export function commonsOffResponse(): NextResponse | null {
  if (commonsEnabled()) return null
  return NextResponse.json({ error: "Not found." }, { status: 404 })
}
