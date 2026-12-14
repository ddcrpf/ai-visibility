import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

type SectionSkeletonProps = {
  label: string
  rows?: number
}

export function SectionSkeleton({ label, rows = 3 }: SectionSkeletonProps) {
  return (
    <Card aria-label={label} aria-live="polite" role="status">
      <CardHeader>
        <span className="sr-only">{label}</span>
      </CardHeader>
      <CardContent className="space-y-3">
        {Array.from({ length: rows }, (_, index) => (
          <Skeleton className={index === 0 ? "h-7 w-2/5" : "h-14 w-full"} key={index} />
        ))}
      </CardContent>
    </Card>
  )
}
