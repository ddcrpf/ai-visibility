import Link from "next/link"

import { SiteHeader } from "@/components/marketing/site-frame"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

type AuthFormProps = {
  title: string
  description: string
  action: (formData: FormData) => void | Promise<void>
  submitLabel: string
  error?: string | null
  alternate: { href: string; label: string }
  workspace?: boolean
  nextPath?: string
}

export function AuthForm({ title, description, action, submitLabel, error, alternate, workspace = false, nextPath }: AuthFormProps) {
  return (
    <div className="min-h-svh bg-background">
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-12">
        <div>
          <h1 className="font-serif text-3xl">{title}</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</p>
        </div>
        <form action={action} className="grid gap-4 rounded-xl border bg-card p-5">
          {nextPath ? <input type="hidden" name="next" value={nextPath} /> : null}
          {workspace ? (
            <label className="grid gap-1.5 text-sm font-medium">
              Workspace name
              <Input name="workspaceName" required minLength={1} maxLength={80} autoComplete="organization" placeholder="Acme Glow" />
            </label>
          ) : null}
          <label className="grid gap-1.5 text-sm font-medium">
            Work email
            <Input name="email" type="email" required autoComplete="email" placeholder="you@brand.in" />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Password
            <Input name="password" type="password" required minLength={8} maxLength={72} autoComplete={workspace ? "new-password" : "current-password"} />
          </label>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <Button type="submit">{submitLabel}</Button>
        </form>
        <p className="text-sm text-muted-foreground">
          <Link href={alternate.href} className="font-medium text-foreground underline-offset-4 hover:underline">{alternate.label}</Link>
        </p>
      </main>
    </div>
  )
}
