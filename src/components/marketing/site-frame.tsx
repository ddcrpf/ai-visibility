import Link from "next/link"

import { Button } from "@/components/ui/button"
import { PROJECT_NAME, PROJECT_TAGLINE } from "@/project"
import { commonsEnabled } from "@/server/commons/flag"

export function SiteHeader() {
  return (
    <header className="border-b bg-background">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4">
        <Link href="/" className="font-semibold tracking-tight">{PROJECT_NAME}</Link>
        <nav aria-label="Site" className="flex items-center gap-1">
          {commonsEnabled() ? (
            <Button asChild variant="ghost" size="sm">
              <Link href="/today">Today’s question</Link>
            </Button>
          ) : null}
          <Button asChild variant="ghost" size="sm">
            <Link href="/sign-in">Sign in</Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/sign-up">Start</Link>
          </Button>
        </nav>
      </div>
    </header>
  )
}

export function SiteFooter() {
  return (
    <footer className="border-t">
      <div className="mx-auto w-full max-w-6xl px-4 py-8 text-sm text-muted-foreground">
        <p>{PROJECT_NAME}. {PROJECT_TAGLINE}</p>
      </div>
    </footer>
  )
}
