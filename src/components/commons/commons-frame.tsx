import Link from "next/link"
import type { ReactNode } from "react"

import { PROJECT_NAME } from "@/project"
import { citiesAttribution } from "@/server/commons/catalog"

import "@/app/commons.css"

export function CommonsFrame({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="commons">
      <div className={wide ? "commons-shell commons-shell-wide" : "commons-shell"}>
        <header className="commons-top">
          <Link href="/today" className="commons-mark">{PROJECT_NAME}</Link>
          <nav className="commons-nav" aria-label="Shared answers">
            <Link href="/today">Today</Link>
            <Link href="/map">Map</Link>
            <Link href="/questions">Archive</Link>
            <Link href="/commons/data">Data</Link>
          </nav>
        </header>
        {children}
        <footer className="commons-foot">
          <p>These are AI-generated answers shared by volunteers. They are unverified and not a representative sample. AnswerLedger is not affiliated with OpenAI, Anthropic or Google. A coordinated group could still skew the results.</p>
          <p><Link href="/commons/delete">Delete my answer</Link></p>
          <p>City search uses the {citiesAttribution()}.</p>
        </footer>
      </div>
    </div>
  )
}
