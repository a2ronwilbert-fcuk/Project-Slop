import { Suspense } from "react"
import { SidebarNav } from "@/components/app/sidebar-nav"
import { UserMenu } from "@/components/app/user-menu"
import { AgentDrawer } from "@/components/agent/agent-drawer"

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-svh">
      <aside className="sticky top-0 hidden h-svh w-56 shrink-0 flex-col border-r bg-sidebar md:flex">
        <div className="flex h-12 items-center gap-2 px-4 text-sm font-medium">
          <span className="grid size-5 place-items-center rounded bg-foreground font-mono text-[10px] text-background">
            L
          </span>
          Ledger
        </div>
        <SidebarNav />
        <div className="mt-auto border-t p-2">
          <Suspense fallback={<div className="h-9" />}>
            <UserMenu />
          </Suspense>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <div className="flex h-12 items-center gap-3 border-b px-4 md:hidden">
          <span className="text-sm font-medium">Ledger</span>
          <SidebarNav compact />
        </div>
        <main className="flex-1">{children}</main>
      </div>

      <AgentDrawer />
    </div>
  )
}
