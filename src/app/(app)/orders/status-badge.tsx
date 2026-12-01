import { cn } from "@/lib/utils"
import type { OrderStatus } from "@/lib/types"

const DOT: Record<OrderStatus, string> = {
  pending: "border border-foreground/60 bg-transparent",
  paid: "bg-foreground/60",
  shipped: "bg-foreground/80",
  completed: "bg-foreground",
  cancelled: "bg-destructive",
}

/** Monochrome status pill: progress is encoded by dot fill, not colour. */
export function OrderStatusBadge({ status, className }: { status: OrderStatus; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center gap-1.5 rounded-sm border px-1.5 text-xs capitalize",
        status === "cancelled" ? "text-muted-foreground line-through decoration-muted-foreground/50" : "text-foreground",
        className
      )}
    >
      <span className={cn("size-1.5 rounded-full", DOT[status])} />
      {status}
    </span>
  )
}
