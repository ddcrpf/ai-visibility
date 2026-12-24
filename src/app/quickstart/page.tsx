import { headers } from "next/headers"
import { notFound } from "next/navigation"
import { connection } from "next/server"

import { QuickstartResults } from "@/components/quickstart/quickstart-results"
import { localQuickstartAllowed, readLatestQuickstartRun } from "@/server/measurement/quickstart/read-results"

export default async function QuickstartResultsPage() {
  await connection()
  const host = (await headers()).get("host")
  if (!localQuickstartAllowed(process.env, host)) notFound()

  const databaseUrl = process.env.DATABASE_URL
  const run = databaseUrl ? await readLatestQuickstartRun(databaseUrl).catch(() => null) : null
  return <QuickstartResults databaseConfigured={Boolean(databaseUrl)} run={run} />
}
