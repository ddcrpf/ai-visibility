import Link from "next/link"

import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"

type ReportEmptyStateProps = { signedIn: boolean; devSignInAvailable: boolean }

export function ReportEmptyState({ signedIn, devSignInAvailable }: ReportEmptyStateProps) {
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyTitle>No report yet</EmptyTitle>
        <EmptyDescription>
          {signedIn
            ? "Start a report to measure your brand across AI answers. Results appear here as an API-backed estimate."
            : "Sign in and start a report to see your AI visibility estimate."}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <div className="flex flex-wrap justify-center gap-2">
          <Button asChild>
            <Link href="/onboarding">Start a report</Link>
          </Button>
          {!signedIn && (
            <Button asChild variant="outline">
              <Link href="/sign-in">Sign in</Link>
            </Button>
          )}
          {!signedIn && devSignInAvailable && (
            <Button asChild variant="ghost">
              <Link href="/dev-sign-in">Development sign-in</Link>
            </Button>
          )}
        </div>
      </EmptyContent>
    </Empty>
  )
}
