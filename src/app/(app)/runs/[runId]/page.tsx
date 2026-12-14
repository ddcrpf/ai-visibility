import { notFound, redirect } from "next/navigation"
import { connection } from "next/server"

import { RunProgress } from "@/components/runs/run-progress"
import { getSessionIdentity } from "@/server/auth/session"
import { getRunProgress } from "@/server/reports/run-progress"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type RunPageProps = { params: Promise<{ runId: string }> }

export default async function RunPage({ params }: RunPageProps) {
  await connection()
  const identity = await getSessionIdentity()
  if (!identity) redirect("/sign-in")
  const { runId } = await params
  if (!UUID.test(runId)) notFound()
  const progress = await getRunProgress(identity, runId)
  if (!progress) notFound()

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Report progress</h1>
      <RunProgress progress={progress} />
    </div>
  )
}
