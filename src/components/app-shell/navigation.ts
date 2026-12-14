import {
  ChartNoAxesCombined,
  FileSearch,
  LibraryBig,
  FilePlus2,
  PackageSearch,
  Settings2,
  Target,
} from "lucide-react"

export const appRoutes = [
  { href: "/onboarding", label: "New report", icon: FilePlus2 },
  { href: "/overview", label: "Overview", icon: ChartNoAxesCombined },
  { href: "/products", label: "Products", icon: PackageSearch },
  { href: "/sources", label: "Sources", icon: LibraryBig },
  { href: "/diagnosis", label: "Diagnosis", icon: FileSearch },
  { href: "/outcomes", label: "Outcomes", icon: Target },
  { href: "/settings", label: "Settings & Billing", icon: Settings2 },
] as const

export function getRouteLabel(pathname: string) {
  return appRoutes.find((route) => pathname.startsWith(route.href))?.label ?? "Overview"
}
