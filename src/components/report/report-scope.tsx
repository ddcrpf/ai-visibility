import { CalendarDays, Globe2, Languages, ListChecks } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import type { VisibilityReport } from "@/features/reporting/types"
import { surfaceLogos } from "@/lib/brand-assets"

const surfaceLabels = {
  chatgpt: "ChatGPT",
  "google-ai-overviews": "Google AI Overviews",
  claude: "Claude",
} as const

type ReportScopeProps = Pick<
  VisibilityReport,
  "questionCount" | "kind" | "generatedAt" | "scope"
>

export function ReportScope({ questionCount, kind, generatedAt, scope }: ReportScopeProps) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
      <ScopeItem icon={ListChecks} text={`${questionCount} questions`} />
      <Separator className="hidden h-4 sm:block" orientation="vertical" />
      <Badge variant="secondary">{formatLabel(kind)} run</Badge>
      <ScopeItem icon={CalendarDays} text={formatDate(generatedAt)} />
      <ScopeItem icon={Globe2} text={formatLabel(scope.market)} />
      <ScopeItem icon={Languages} text={formatLabel(scope.language)} />
      {scope.surfaces.map((surface) => (
        <Badge key={surface} variant="outline">
          <BrandLogo decorative name={surfaceLabels[surface]} size="xs" src={surfaceLogos[surface]} />
          {surfaceLabels[surface]}
        </Badge>
      ))}
    </div>
  )
}

function ScopeItem({ icon: Icon, text }: { icon: typeof CalendarDays; text: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Icon className="size-3.5" aria-hidden="true" />
      {text}
    </span>
  )
}

function formatLabel(value: string) {
  return value.replaceAll("-", " ").replace(/\b\w/g, (character) => character.toUpperCase())
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value))
}
import { BrandLogo } from "@/components/brand/brand-logo"
