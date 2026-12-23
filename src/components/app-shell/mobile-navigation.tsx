"use client"

import * as React from "react"
import { Menu } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { appRoutes } from "@/components/app-shell/navigation"
import { PROJECT_NAME } from "@/project"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"

type MobileNavigationProps = {
  pathname?: string
}

export function MobileNavigation({ pathname: suppliedPathname }: MobileNavigationProps) {
  const currentPathname = usePathname()
  const pathname = suppliedPathname ?? currentPathname
  const [open, setOpen] = React.useState(false)

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button aria-label="Open navigation" className="md:hidden" size="icon" variant="ghost">
          <Menu aria-hidden="true" />
        </Button>
      </SheetTrigger>
      <SheetContent aria-describedby="product-navigation-description" aria-label="Product navigation" side="left">
        <SheetHeader>
          <SheetTitle>Product navigation</SheetTitle>
          <SheetDescription id="product-navigation-description">
            {PROJECT_NAME} workspace
          </SheetDescription>
        </SheetHeader>
        <nav className="flex flex-col gap-1 px-3" aria-label="Mobile navigation">
          {appRoutes.map((route) => {
            const active = pathname.startsWith(route.href)
            return (
              <Link
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
                  active && "bg-accent text-accent-foreground",
                )}
                href={route.href}
                key={route.href}
                onClick={() => setOpen(false)}
              >
                <route.icon className="size-4" aria-hidden="true" />
                {route.label}
              </Link>
            )
          })}
        </nav>
      </SheetContent>
    </Sheet>
  )
}
