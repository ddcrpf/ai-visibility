import type { Metadata } from "next"

import { LandingPage } from "@/components/marketing/landing-page"

export const metadata: Metadata = {
  title: "AI Visibility",
  description: "Measure whether AI assistants recommend your brand.",
}

export default function HomePage() {
  return <LandingPage />
}
