"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

import { WorkspaceSwitcher } from "@/components/app-shell/workspace-switcher"
import { appRoutes } from "@/components/app-shell/navigation"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import { TooltipProvider } from "@/components/ui/tooltip"

type AppSidebarProps = {
  pathname?: string
}

export function AppSidebar({ pathname: suppliedPathname }: AppSidebarProps) {
  const currentPathname = usePathname()
  const pathname = suppliedPathname ?? currentPathname

  return (
    <TooltipProvider>
      <Sidebar collapsible="icon" variant="sidebar">
        <SidebarHeader className="py-3">
          <WorkspaceSwitcher />
        </SidebarHeader>
        <SidebarSeparator />
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Visibility intelligence</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {appRoutes.map((route) => {
                  const active = pathname.startsWith(route.href)
                  return (
                    <SidebarMenuItem key={route.href}>
                      <SidebarMenuButton asChild isActive={active} tooltip={route.label}>
                        <Link aria-current={active ? "page" : undefined} href={route.href}>
                          <route.icon aria-hidden="true" />
                          <span>{route.label}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  )
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter className="items-end">
          <SidebarTrigger aria-label="Collapse navigation" />
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>
    </TooltipProvider>
  )
}
