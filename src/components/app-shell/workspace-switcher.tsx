"use client"

import { ChevronsUpDown } from "lucide-react"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar"

export type WorkspaceIdentity = {
  workspaceName: string | null
  brandName: string | null
  sample?: boolean
}

function initials(value: string): string {
  const parts = value.trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "—"
}

export function WorkspaceSwitcher({ workspaceName, brandName, sample = false }: WorkspaceIdentity) {
  const title = workspaceName?.trim() || "No workspace"
  const subtitle = sample
    ? "Sample report"
    : brandName?.trim() || (workspaceName ? "No brand yet" : "Sign in to open a workspace")
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton className="h-auto py-2" size="lg">
              <Avatar className="rounded-lg" size="sm">
                <AvatarFallback className="rounded-lg bg-primary text-primary-foreground">{initials(title)}</AvatarFallback>
              </Avatar>
              <span className="min-w-0 flex-1 text-left">
                <span className="block truncate font-medium">{title}</span>
                <span className="block truncate text-xs text-muted-foreground">{subtitle}</span>
              </span>
              <ChevronsUpDown className="ml-auto text-muted-foreground" aria-hidden="true" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="right">
            <DropdownMenuLabel>Workspace</DropdownMenuLabel>
            <DropdownMenuItem>
              <Avatar size="sm">
                <AvatarFallback>{initials(title)}</AvatarFallback>
              </Avatar>
              {title}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
