import Link from "next/link"

import { SiteFooter, SiteHeader } from "@/components/marketing/site-frame"
import { Button } from "@/components/ui/button"
import { PROJECT_NAME, PROJECT_POSITIONING, PROJECT_TAGLINE } from "@/project"
import { commonsEnabled } from "@/server/commons/flag"

export function LandingPage() {
  return (
    <div className="min-h-svh bg-background">
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-16">
        <p className="text-sm font-medium tracking-tight text-muted-foreground">{PROJECT_NAME}</p>
        <h1 className="font-serif text-4xl tracking-tight">{PROJECT_TAGLINE}</h1>
        <p className="text-base leading-relaxed text-muted-foreground">{PROJECT_POSITIONING}</p>
        <div className="flex gap-3">
          <Button asChild><Link href="/sign-up">Start a workspace</Link></Button>
          <Button asChild variant="outline"><Link href="/overview">View the sample report</Link></Button>
          {commonsEnabled() ? <Button asChild variant="outline"><Link href="/today">Share an assistant answer</Link></Button> : null}
        </div>
      </main>
      <SiteFooter />
    </div>
  )
}
