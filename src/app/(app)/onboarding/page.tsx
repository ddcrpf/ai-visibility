import { redirect } from "next/navigation"
import { connection } from "next/server"

import { StartReportForm } from "@/components/onboarding/start-report-form"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { getSessionIdentity } from "@/server/auth/session"
import { DEFAULT_CITY_IDS, INDIA_CITIES, INDIA_MARKET } from "@/server/measurement/cities"
import { TARGET_REGISTRY } from "@/server/measurement/targets"
import { REPORT_POLICY } from "@/server/reports/create-run"
import { MESSAGES } from "@/server/reports/start-report"

import { submitReport } from "./actions"

type OnboardingPageProps = { searchParams: Promise<{ error?: string | string[] }> }

export default async function OnboardingPage({ searchParams }: OnboardingPageProps) {
  await connection()
  if (!(await getSessionIdentity())) redirect("/sign-in?next=/onboarding")
  const { error } = await searchParams
  const message = typeof error === "string" && Object.hasOwn(MESSAGES, error) ? MESSAGES[error as keyof typeof MESSAGES] : null

  return (
    <Card className="mx-auto w-full max-w-2xl">
      <CardHeader>
        <CardTitle>New report</CardTitle>
        <CardDescription>Define the brand and review the buyer questions to measure across AI answers.</CardDescription>
      </CardHeader>
      <CardContent>
        <StartReportForm
          action={submitReport}
          submissionId={crypto.randomUUID()}
          market={INDIA_MARKET}
          cities={INDIA_CITIES.map(({ id, name }) => ({ id, name }))}
          defaultCityIds={DEFAULT_CITY_IDS}
          targets={TARGET_REGISTRY().map(({ key, enabled }) => ({ key, enabled }))}
          maxTasks={REPORT_POLICY.maxTasks}
          maxQuestions={REPORT_POLICY.maxQuestions}
          message={message}
        />
      </CardContent>
    </Card>
  )
}
