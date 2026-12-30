"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

import { WorkspaceSwitcher, type WorkspaceIdentity } from "@/components/app-shell/workspace-switcher"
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
  workspace?: WorkspaceIdentity
}

export function AppSidebar({ pathname: suppliedPathname, workspace }: AppSidebarProps) {
  const currentPathname = usePathname()
  const pathname = suppliedPathname ?? currentPathname

  return (
    <TooltipProvider>
      <Sidebar collapsible="icon" variant="sidebar">
        <SidebarHeader className="py-3">
          <WorkspaceSwitcher
            brandName={workspace?.brandName ?? null}
            sample={workspace?.sample}
            workspaceName={workspace?.workspaceName ?? null}
          />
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
