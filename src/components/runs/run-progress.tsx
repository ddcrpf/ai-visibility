import Link from "next/link"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { RunProgressData } from "@/server/reports/run-progress"

import { RunPolling } from "./run-polling"

const TERMINAL_STATUSES = ["completed", "partial", "failed", "cancelled"]

export function RunProgress({ progress }: Readonly<{ progress: RunProgressData }>) {
  const terminal = TERMINAL_STATUSES.includes(progress.status)
  return (
    <Card>
      {terminal ? null : <RunPolling />}
      <CardHeader>
        <CardTitle>Report status: {progress.status}</CardTitle>
        <CardDescription>
          {progress.surfaces.some((surface) => surface.apiEstimate)
            ? "Answers from the OpenAI and Anthropic APIs are estimates, not an exact observation of the ChatGPT or Claude apps."
            : "Measured on the surfaces below."}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        <p className="text-base font-medium">{progress.completed} of {progress.planned} measurements</p>
        {progress.surfaces.length > 0 ? (
          <div>
            <p className="font-medium">Surfaces measured</p>
            <ul className="list-disc pl-5 text-muted-foreground">
              {progress.surfaces.map((surface) => (
                <li key={surface.key}>{surface.label}</li>
              ))}
            </ul>
          </div>
        ) : null}
        <ul className="flex flex-wrap gap-x-6 gap-y-1 text-muted-foreground">
          <li>Failed: {progress.failed}</li>
          <li>Queued: {progress.queued}</li>
          <li>In progress: {progress.leased}</li>
        </ul>
        {progress.unavailable.length > 0 ? (
          <div>
            <p className="font-medium">Not measured</p>
            <ul className="list-disc pl-5 text-muted-foreground">
              {progress.unavailable.map((target) => (
                <li key={target.key}>{target.key}: {target.reason}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {terminal ? (
          <Link href="/overview" className="font-medium underline underline-offset-4">View overview</Link>
        ) : null}
      </CardContent>
    </Card>
  )
}
