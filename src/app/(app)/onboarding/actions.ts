"use server"

import { redirect } from "next/navigation"

import { splitCompetitors } from "@/lib/competitor-entries"
import { getSessionIdentity } from "@/server/auth/session"
import { startReport, StartReportError, type StartReportInput } from "@/server/reports/start-report"

function splitLines(value: FormDataEntryValue | null, separator: RegExp): string[] {
  return typeof value === "string" ? value.split(separator).map((part) => part.trim()).filter(Boolean) : []
}

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value : ""
}

/** The reviewed questions arrive as one JSON field; parseReportInput validates every item. */
function reviewedQuestions(value: FormDataEntryValue | null): StartReportInput["questions"] {
  if (typeof value !== "string") return []
  try {
    const parsed: unknown = JSON.parse(value)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export async function submitReport(formData: FormData): Promise<void> {
  const identity = await getSessionIdentity()
  if (!identity) redirect("/sign-in?next=/onboarding")
  const brandName = text(formData.get("brandName"))

  let runId: string
  try {
    ;({ runId } = await startReport(identity, {
      brandName,
      brandAliases: splitLines(formData.get("brandAliases"), /,/),
      competitors: splitCompetitors(text(formData.get("competitors"))),
      questions: reviewedQuestions(formData.get("questions")),
      market: text(formData.get("market")),
      language: text(formData.get("language")),
      targetKeys: formData.getAll("targetKeys").filter((key): key is string => typeof key === "string"),
      cities: formData.getAll("cities").filter((city): city is string => typeof city === "string"),
      submissionId: text(formData.get("submissionId")),
    }))
  } catch (error) {
    redirect(`/onboarding?error=${error instanceof StartReportError ? error.code : "failed"}`)
  }
  redirect(`/runs/${runId}`)
}
