import { headers } from "next/headers"
import { notFound } from "next/navigation"
import { connection } from "next/server"

import { QuickstartResults } from "@/components/quickstart/quickstart-results"
import { loadQuickstartPage, localQuickstartAllowed } from "@/server/measurement/quickstart/read-results"

export default async function QuickstartResultsPage() {
  await connection()
  const host = (await headers()).get("host")
  if (!localQuickstartAllowed(process.env, host)) notFound()

  const page = await loadQuickstartPage(process.env.DATABASE_URL)
  return <QuickstartResults databaseConfigured={page.databaseConfigured} databaseError={page.databaseError} run={page.run} />
}
