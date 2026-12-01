"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Boxes, FileText, Sparkles, Users } from "lucide-react"
import { cn } from "@/lib/utils"
import { openAgent } from "@/components/agent/agent-events"

const NAV = [
  { href: "/inventory", label: "Inventory", icon: Boxes },
  { href: "/customers", label: "Customers", icon: Users },
  { href: "/orders", label: "Orders", icon: FileText },
]

export function SidebarNav({ compact }: { compact?: boolean }) {
  const pathname = usePathname()

  if (compact) {
    return (
      <nav className="flex items-center gap-1 overflow-x-auto">
        {NAV.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "rounded px-2 py-1 text-sm text-muted-foreground",
              pathname.startsWith(item.href) && "bg-muted text-foreground"
            )}
          >
            {item.label}
          </Link>
        ))}
        <button onClick={openAgent} className="rounded px-2 py-1 text-sm text-muted-foreground">
          Agent
        </button>
      </nav>
    )
  }

  return (
    <nav className="flex flex-col gap-0.5 px-2 py-2">
      {NAV.map((item) => {
        const active = pathname.startsWith(item.href)
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "flex h-8 items-center gap-2 rounded-md px-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
              active && "bg-muted font-medium text-foreground"
            )}
          >
            <item.icon className="size-4" />
            {item.label}
          </Link>
        )
      })}
      <button
        onClick={openAgent}
        className="mt-3 flex h-8 items-center gap-2 rounded-md border px-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <Sparkles className="size-4" />
        Ask agent
        <kbd className="ml-auto rounded border bg-background px-1 font-mono text-[10px]">⌘K</kbd>
      </button>
    </nav>
  )
}
