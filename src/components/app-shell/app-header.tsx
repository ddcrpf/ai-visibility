"use client"

import { Bell } from "lucide-react"
import { usePathname } from "next/navigation"

import { getRouteLabel } from "@/components/app-shell/navigation"
import { MobileNavigation } from "@/components/app-shell/mobile-navigation"
import { Breadcrumb, BreadcrumbItem, BreadcrumbList, BreadcrumbPage } from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
import { SidebarTrigger } from "@/components/ui/sidebar"

export function AppHeader() {
  const pathname = usePathname()

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur md:px-6">
      <MobileNavigation pathname={pathname} />
      <SidebarTrigger aria-label="Toggle desktop navigation" className="hidden md:inline-flex" />
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbPage>{getRouteLabel(pathname)}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <Button aria-label="Notifications — none" className="ml-auto" disabled size="icon-sm" variant="ghost">
        <Bell aria-hidden="true" />
      </Button>
      <span className="grid size-8 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
        PC
      </span>
    </header>
  )
}
