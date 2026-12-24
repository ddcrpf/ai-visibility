"use client"

import * as React from "react"
import { Check, ChevronsUpDown, RotateCcw } from "lucide-react"

import { BrandLogo } from "@/components/brand/brand-logo"
import { Button } from "@/components/ui/button"
import { Command, CommandGroup, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { defaultReportFilters, surfaceOrder } from "@/features/reporting/search-params"
import type { ReportFilters as ReportFilterValues, SurfaceId } from "@/features/reporting/types"
import { cn } from "@/lib/utils"
import { surfaceLogos } from "@/lib/brand-assets"

const periodOptions = [
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "all", label: "All time" },
] as const
const marketOptions = [
  { value: "global", label: "Global" },
  { value: "india", label: "India" },
  { value: "united-states", label: "United States" },
  { value: "germany", label: "Germany" },
  { value: "united-kingdom", label: "United Kingdom" },
] as const
const languageOptions = [
  { value: "english", label: "English" },
  { value: "hindi", label: "Hindi" },
  { value: "german", label: "German" },
  { value: "spanish", label: "Spanish" },
] as const
const surfaceLabels: Record<SurfaceId, string> = {
  chatgpt: "ChatGPT",
  "google-ai-overviews": "Google AI Overviews",
  claude: "Claude",
}

type ReportFiltersProps = {
  value: ReportFilterValues
  onApply: (filters: ReportFilterValues) => void
  lockScope?: boolean
  measuredLabels?: string[]
}

export function ReportFilters({ value, onApply, lockScope = false, measuredLabels }: ReportFiltersProps) {
  const valueKey = JSON.stringify(value)
  const [filterState, setFilterState] = React.useState(() => ({
    valueKey,
    draft: { ...value, surfaces: [...value.surfaces] },
  }))

  if (filterState.valueKey !== valueKey) {
    setFilterState({
      valueKey,
      draft: { ...value, surfaces: [...value.surfaces] },
    })
  }

  const draft = filterState.draft
  const isDirty = JSON.stringify(draft) !== JSON.stringify(value)
  const isDefault = JSON.stringify(value) === JSON.stringify(defaultReportFilters)

  function update<Key extends keyof ReportFilterValues>(key: Key, nextValue: ReportFilterValues[Key]) {
    setFilterState((current) => ({
      ...current,
      draft: { ...current.draft, [key]: nextValue },
    }))
  }

  function toggleSurface(surface: SurfaceId) {
    const selected = draft.surfaces.includes(surface)
    const surfaces = selected
      ? draft.surfaces.filter((item) => item !== surface)
      : surfaceOrder.filter((item) => [...draft.surfaces, surface].includes(item))
    if (surfaces.length > 0) update("surfaces", surfaces)
  }

  function reset() {
    const defaults = { ...defaultReportFilters, surfaces: [...defaultReportFilters.surfaces] }
    setFilterState({ valueKey: JSON.stringify(defaults), draft: defaults })
    onApply(defaults)
  }

  return (
    <div
      className="flex w-full flex-nowrap items-end gap-2 overflow-x-auto pb-2 [scrollbar-width:thin] xl:w-auto xl:flex-wrap xl:overflow-visible xl:pb-0"
      aria-label="Report filters"
    >
      <FilterSelect
        label="Period"
        options={periodOptions}
        value={draft.period}
        onChange={(period) => update("period", period)}
      />
      <FilterSelect
        disabled={lockScope}
        label="Market"
        options={marketOptions}
        value={draft.market}
        onChange={(market) => update("market", market)}
      />
      <FilterSelect
        disabled={lockScope}
        label="Language"
        options={languageOptions}
        value={draft.language}
        onChange={(language) => update("language", language)}
      />
      {measuredLabels ? (
        <p className="shrink-0 self-center text-xs text-muted-foreground">
          {measuredLabels.length === 0 ? "No assistant measured" : measuredLabels.join(", ")}
        </p>
      ) : (
      <Popover>
        <PopoverTrigger asChild>
          <Button aria-label="AI surfaces" className="h-10 min-w-36 shrink-0 justify-between" variant="outline">
            {draft.surfaces.length} surfaces
            <ChevronsUpDown className="text-muted-foreground" aria-hidden="true" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 p-1">
          <Command>
            <CommandList>
              <CommandGroup heading="AI surfaces">
                {surfaceOrder.map((surface) => (
                  <CommandItem
                    data-checked={draft.surfaces.includes(surface)}
                    key={surface}
                    onSelect={() => toggleSurface(surface)}
                  >
                    <Check
                      className={cn(
                        "size-4",
                        draft.surfaces.includes(surface) ? "opacity-100" : "opacity-0",
                      )}
                    />
                    <BrandLogo name={surfaceLabels[surface]} size="xs" src={surfaceLogos[surface]} />
                    {surfaceLabels[surface]}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      )}
      {lockScope && <p className="shrink-0 self-center text-xs text-muted-foreground">Fixed by this report&apos;s study</p>}
      {isDirty && <Button className="h-10 shrink-0" onClick={() => onApply(draft)}>Apply filters</Button>}
      {(isDirty || !isDefault) && (
        <Button className="h-10 shrink-0" onClick={reset} variant="ghost">
          <RotateCcw data-icon="inline-start" />
          Reset filters
        </Button>
      )}
    </div>
  )
}

type FilterSelectProps<Value extends string> = {
  label: string
  value: Value
  options: readonly { value: Value; label: string }[]
  onChange: (value: Value) => void
  disabled?: boolean
}

function FilterSelect<Value extends string>({ label, value, options, onChange, disabled }: FilterSelectProps<Value>) {
  return (
    <Select disabled={disabled} value={value} onValueChange={(nextValue) => onChange(nextValue as Value)}>
      <SelectTrigger aria-label={label} className="h-10 min-w-36 shrink-0">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
