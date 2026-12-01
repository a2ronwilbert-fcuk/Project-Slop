"use client"

import Link from "next/link"
import { Check } from "lucide-react"
import { Button } from "@/components/ui/button"
import { formatIDR } from "@/lib/format"
import { InvoicePdfButton } from "@/app/(app)/orders/orders-view"

export function InvoiceCommittedCard({
  result,
}: {
  result: { order_id: string; order_number: string; invoice_number: string; total: number; status?: string; customer?: string | null }
}) {
  return (
    <div className="rounded-lg border bg-background">
      <div className="flex items-center gap-2 border-b px-3 py-2 text-xs font-medium">
        <span className="grid size-4 place-items-center rounded-full bg-foreground text-background">
          <Check className="size-2.5" />
        </span>
        {result.status === "completed" ? "Order lunas & selesai" : "Order committed"}
      </div>
      <div className="grid grid-cols-3 px-3 py-2.5 text-xs">
        <div>
          <div className="text-muted-foreground">Order</div>
          <div className="font-mono text-[11.5px] tabular-nums">{result.order_number}</div>
        </div>
        <div>
          <div className="text-muted-foreground">Invoice</div>
          <div className="font-mono text-[11.5px] tabular-nums">{result.invoice_number}</div>
        </div>
        <div className="text-right">
          <div className="text-muted-foreground">Total</div>
          <div className="font-medium tabular-nums">{formatIDR(result.total)}</div>
        </div>
      </div>
      <div className="flex justify-end gap-1.5 border-t px-3 py-2">
        <Button variant="ghost" size="xs" asChild>
          <Link href={`/orders?q=${result.order_number}`}>View order</Link>
        </Button>
        <InvoicePdfButton orderId={result.order_id} />
      </div>
    </div>
  )
}
