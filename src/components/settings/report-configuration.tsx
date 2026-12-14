"use client"

import * as React from "react"
import { TriangleAlert } from "lucide-react"

import { BrandLogo } from "@/components/brand/brand-logo"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import type { ReportFilters, SurfaceId } from "@/features/reporting/types"
import { surfaceLogos } from "@/lib/brand-assets"

const surfaceLabels: Record<SurfaceId, string> = {
  chatgpt: "ChatGPT",
  "google-ai-overviews": "Google AI Overviews",
  claude: "Claude",
}

export type ReportConfigurationValue = {
  market: ReportFilters["market"]
  language: ReportFilters["language"]
  surfaces: readonly SurfaceId[]
  competitors: string
  intentCategories: string
  productScope: string
}

export function ReportConfiguration({ initial }: { initial: ReportConfigurationValue }) {
  const [configuration, setConfiguration] = React.useState(() => ({
    ...initial,
    surfaces: [...initial.surfaces],
  }))
  const [saved, setSaved] = React.useState(false)

  function toggleSurface(surface: SurfaceId) {
    const isSelected = configuration.surfaces.includes(surface)
    const surfaces = isSelected
      ? configuration.surfaces.filter((item) => item !== surface)
      : [...configuration.surfaces, surface]

    if (surfaces.length > 0) {
      setConfiguration({ ...configuration, surfaces })
      setSaved(false)
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Field label="Market">
        <Select value={configuration.market} onValueChange={(market) => setConfiguration({ ...configuration, market: market as ReportFilters["market"] })}>
          <SelectTrigger aria-label="Report market" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="global">Global</SelectItem><SelectItem value="india">India</SelectItem><SelectItem value="united-states">United States</SelectItem><SelectItem value="germany">Germany</SelectItem></SelectContent>
        </Select>
      </Field>
      <Field label="Language">
        <Select value={configuration.language} onValueChange={(language) => setConfiguration({ ...configuration, language: language as ReportFilters["language"] })}>
          <SelectTrigger aria-label="Report language" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="english">English</SelectItem><SelectItem value="hindi">Hindi</SelectItem><SelectItem value="german">German</SelectItem><SelectItem value="spanish">Spanish</SelectItem></SelectContent>
        </Select>
      </Field>
      <Field className="lg:col-span-2" label="AI surfaces">
        <div className="flex flex-wrap gap-2">
          {(Object.keys(surfaceLabels) as SurfaceId[]).map((surface) => (
            <Button
              aria-label={surfaceLabels[surface]}
              aria-pressed={configuration.surfaces.includes(surface)}
              key={surface}
              onClick={() => toggleSurface(surface)}
              type="button"
              variant={configuration.surfaces.includes(surface) ? "default" : "outline"}
            >
              <BrandLogo name={surfaceLabels[surface]} size="xs" src={surfaceLogos[surface]} />
              {surfaceLabels[surface]}
            </Button>
          ))}
        </div>
      </Field>
      <Field label="Competitors">
        <Input aria-label="Competitors" value={configuration.competitors} onChange={(event) => setConfiguration({ ...configuration, competitors: event.target.value })} />
      </Field>
      <Field label="Product scope">
        <Input aria-label="Product scope" value={configuration.productScope} onChange={(event) => setConfiguration({ ...configuration, productScope: event.target.value })} />
      </Field>
      <Field className="lg:col-span-2" label="Intent categories">
        <Textarea aria-label="Intent categories" value={configuration.intentCategories} onChange={(event) => setConfiguration({ ...configuration, intentCategories: event.target.value })} />
      </Field>
      <div className="lg:col-span-2">
        <AlertDialog>
          <AlertDialogTrigger asChild><Button>Save report configuration</Button></AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogMedia><TriangleAlert className="text-amber-600" /></AlertDialogMedia>
              <AlertDialogTitle>Start a new comparison baseline?</AlertDialogTitle>
              <AlertDialogDescription>
                These changes alter what the report measures. Future runs will not compare directly with your current baseline.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep current configuration</AlertDialogCancel>
              <AlertDialogAction onClick={() => setSaved(true)}>Save and start new baseline</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        {saved && (
          <p className="mt-3 text-sm text-emerald-700" role="status">
            Report configuration saved. Future runs will use a new comparison baseline.
          </p>
        )}
      </div>
    </div>
  )
}

function Field({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return <div className={className}><span className="mb-2 block text-sm font-medium">{label}</span>{children}</div>
}
