import { LockKeyhole } from "lucide-react"
import Link from "next/link"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

type UpgradeStateProps = {
  capability: string
  plan: "Pro" | "Agency" | "Enterprise"
}

export function UpgradeState({ capability, plan }: UpgradeStateProps) {
  return (
    <Card className="border-dashed bg-card/80">
      <CardHeader>
        <div className="mb-2 flex items-center gap-2">
          <span className="grid size-8 place-items-center rounded-lg bg-muted text-muted-foreground">
            <LockKeyhole className="size-4" aria-hidden="true" />
          </span>
          <Badge variant="secondary">{plan}</Badge>
        </div>
        <CardTitle>{capability} requires {plan}</CardTitle>
        <CardDescription>Your brand report remains available.</CardDescription>
      </CardHeader>
      <CardContent>
        <Button asChild size="sm">
          <Link href="/settings?section=billing">View plan options</Link>
        </Button>
      </CardContent>
    </Card>
  )
}
