import Link from "next/link"

import { SiteFooter, SiteHeader } from "@/components/marketing/site-frame"
import { Button } from "@/components/ui/button"

export function LandingPage() {
  return (
    <div className="min-h-svh bg-background">
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-16">
        <h1 className="font-serif text-4xl tracking-tight">See whether AI assistants recommend your brand</h1>
        <p className="text-base leading-relaxed text-muted-foreground">
          An open-source experiment in measuring how a brand shows up in AI answers: it asks a fixed set of buyer
          questions across AI surfaces, stores the raw answers, and scores mentions, recommendations and citations.
        </p>
        <div className="flex gap-3">
          <Button asChild><Link href="/sign-up">Start a workspace</Link></Button>
          <Button asChild variant="outline"><Link href="/overview">View the sample report</Link></Button>
        </div>
      </main>
      <SiteFooter />
    </div>
  )
}
