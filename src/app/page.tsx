import type { Metadata } from "next"

import { LandingPage } from "@/components/marketing/landing-page"
import { PROJECT_NAME, PROJECT_TAGLINE } from "@/project"

export const metadata: Metadata = {
  title: PROJECT_NAME,
  description: PROJECT_TAGLINE,
}

export default function HomePage() {
  return <LandingPage />
}
