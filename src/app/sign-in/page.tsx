import type { Metadata } from "next"

import { AuthForm } from "@/components/auth/auth-form"
import { PROJECT_NAME } from "@/project"
import { safeNextPath } from "@/server/auth/credentials"

import { signIn } from "./actions"

export const metadata: Metadata = { title: `Sign in — ${PROJECT_NAME}` }

const errors: Record<string, string> = {
  invalid: "Use a work email and a password of 8 to 72 characters.",
  unconfigured: "Sign-in is not configured yet. The workspace needs Supabase Auth and APP_AUTH_SECRET, or a development APP_AUTH_SECRET.",
  unavailable: "Sign-in did not complete. Try again.",
  credentials: "That email and password do not match.",
  "no-workspace": "This account has no workspace. Create one to continue.",
}

type SignInPageProps = { searchParams: Promise<{ error?: string; next?: string }> }

export default async function SignInPage({ searchParams }: SignInPageProps) {
  const params = await searchParams
  const nextPath = safeNextPath(params.next)
  return (
    <AuthForm
      title="Sign in"
      description="Use the workspace email. A new brand starts at Create a workspace."
      action={signIn}
      submitLabel="Sign in"
      error={params.error ? errors[params.error] ?? errors.unavailable : null}
      alternate={{ href: "/sign-up", label: "Create a workspace" }}
      nextPath={nextPath}
    />
  )
}
