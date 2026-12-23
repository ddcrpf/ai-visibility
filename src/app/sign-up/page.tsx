import type { Metadata } from "next"

import { AuthForm } from "@/components/auth/auth-form"
import { PROJECT_NAME } from "@/project"

import { signUp } from "./actions"

export const metadata: Metadata = { title: `Create a workspace — ${PROJECT_NAME}` }

const errors: Record<string, string> = {
  invalid: "Add a workspace name, a work email, and a password of 8 to 72 characters.",
  unconfigured: "Accounts are not configured yet. Set Supabase Auth and APP_AUTH_SECRET before customers sign up.",
  unavailable: "The workspace was not created. Try again.",
  exists: "An account with that email already exists. Sign in instead.",
  forbidden: "That workspace already belongs to someone else.",
  "invalid-account": "The account service returned an id this app cannot use.",
}

type SignUpPageProps = { searchParams: Promise<{ error?: string }> }

export default async function SignUpPage({ searchParams }: SignUpPageProps) {
  const { error } = await searchParams
  return (
    <AuthForm
      title="Create a workspace"
      description="One workspace per brand. You can add competitors, cities and buyer questions on the next screen."
      action={signUp}
      submitLabel="Create workspace"
      error={error ? errors[error] ?? errors.unavailable : null}
      alternate={{ href: "/sign-in", label: "I already have a workspace" }}
      workspace
    />
  )
}
