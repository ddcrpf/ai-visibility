"use client"

import { RotateCcw } from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"

type SectionErrorProps = {
  title: string
  description?: string
  onRetry: () => void
  provider?: string
}

export function SectionError({
  title,
  description = "The rest of your report is still available.",
  onRetry,
  provider,
}: SectionErrorProps) {
  const retryLabel = provider ?? title.split(" ")[0]

  return (
    <Alert className="gap-3 border-destructive/20 bg-destructive/5 p-4">
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{description}</AlertDescription>
      <Button className="mt-1 w-fit" onClick={onRetry} size="sm" variant="outline">
        <RotateCcw data-icon="inline-start" />
        Retry {retryLabel}
      </Button>
    </Alert>
  )
}
