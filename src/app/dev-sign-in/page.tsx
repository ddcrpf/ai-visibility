import { notFound } from "next/navigation"
import { connection } from "next/server"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { devAuthSecret } from "@/server/auth/dev-session"

import { devSignIn } from "./actions"

const ERRORS: Record<string, string> = {
  invalid: "Use 1-64 letters, digits, hyphens or underscores for the user id and 1-80 characters for the organization.",
  forbidden: "That organization already exists and this user is not an active member.",
}

type DevSignInPageProps = {
  searchParams: Promise<{ error?: string | string[] }>
}

export default async function DevSignInPage({ searchParams }: DevSignInPageProps) {
  await connection()
  if (!devAuthSecret()) notFound()
  const { error } = await searchParams
  const message = typeof error === "string" && Object.hasOwn(ERRORS, error) ? ERRORS[error] : null

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-md items-center p-4">
      <Card className="w-full">
        <CardHeader>
          <CardTitle>Local development sign-in</CardTitle>
          <CardDescription>Development only. Signs in as the given user and creates the organization on first use.</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={devSignIn} className="grid gap-4">
            <label className="grid gap-1.5 text-sm font-medium">
              User id
              <Input name="userId" required minLength={1} maxLength={64} pattern="[A-Za-z0-9_\-]+" autoComplete="username" />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              Organization name
              <Input name="organizationName" required minLength={1} maxLength={80} autoComplete="organization" />
            </label>
            {message ? <p role="alert" className="text-sm text-destructive">{message}</p> : null}
            <Button type="submit">Sign in</Button>
          </form>
        </CardContent>
      </Card>
    </main>
  )
}
