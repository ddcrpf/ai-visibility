import { AppHeader } from "@/components/app-shell/app-header"
import { AppSidebar } from "@/components/app-shell/app-sidebar"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { rapidReportFixture } from "@/features/reporting/fixtures"
import { getSessionIdentity, sampleReportEnabled } from "@/server/auth/session"
import { getWorkspaceSettings } from "@/server/settings/workspace-settings"

export default async function ApplicationLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const identity = await getSessionIdentity().catch(() => null)
  let workspaceName: string | null = null
  let brandName: string | null = null
  let sample = false
  if (identity) {
    try {
      const settings = await getWorkspaceSettings(identity)
      workspaceName = settings?.workspaceName ?? null
      brandName = settings?.study?.brandName ?? null
    } catch {
      workspaceName = null
      brandName = null
    }
  } else if (sampleReportEnabled()) {
    sample = true
    workspaceName = "Sample workspace"
    brandName = rapidReportFixture.brandName
  }

  return (
    <SidebarProvider>
      <AppSidebar workspace={{ workspaceName, brandName, sample }} />
      <SidebarInset>
        <AppHeader />
        <div className="mx-auto w-full max-w-[1600px] flex-1 p-4 md:p-6">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  )
}
