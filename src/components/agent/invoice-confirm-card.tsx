"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { AlertTriangle, Check, Loader2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { previewInvoice } from "@/lib/agent/actions"
import type { Quote } from "@/lib/data"
import { formatIDR } from "@/lib/format"
import { InvoicePdfButton } from "@/app/(app)/orders/orders-view"

type ConfirmInput = { customer_id: string; items: { product_id: string; qty: number }[]; notes?: string }

/** Interactive approval card for `confirm_invoice` (state: approval-requested). */
export function InvoiceConfirmCard({
  input,
  onApprove,
  onDeny,
}: {
  input: ConfirmInput
  onApprove: () => void
  onDeny: () => void
}) {
  const [quote, setQuote] = useState<Quote | { error: string } | null>(null)
  const [decided, setDecided] = useState(false)

  // Keyed on the serialised input: message parts get new identities on every stream chunk.
  const inputKey = JSON.stringify(input)
  useEffect(() => {
    let cancelled = false
    previewInvoice(JSON.parse(inputKey)).then((q) => !cancelled && setQuote(q))
    return () => {
      cancelled = true
    }
  }, [inputKey])

  return (
    <div className="overflow-hidden rounded-lg border bg-background">
      <div className="flex items-center justify-between border-b px-3 py-2">
        <span className="text-xs font-medium">Confirm order &amp; invoice</span>
        <span className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">Draft</span>
      </div>

      {!quote ? (
        <div className="flex h-24 items-center justify-center text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
        </div>
      ) : "error" in quote ? (
        <p className="p-3 text-sm text-destructive">{quote.error}</p>
      ) : (
        <>
          <div className="px-3 pt-3">
            <div className="text-[11px] text-muted-foreground">Bill to</div>
            <div className="text-sm font-medium">{quote.customer?.company ?? quote.customer?.name ?? "Unknown"}</div>
            {quote.customer?.company && <div className="text-xs text-muted-foreground">{quote.customer.name}</div>}
          </div>

          <table className="mt-3 w-full text-xs">
            <thead>
              <tr className="border-y text-muted-foreground">
                <th className="px-3 py-1.5 text-left font-normal">Item</th>
                <th className="px-2 py-1.5 text-right font-normal">Qty</th>
                <th className="px-3 py-1.5 text-right font-normal">Amount</th>
              </tr>
            </thead>
            <tbody>
              {quote.lines.map((l) => (
                <tr key={l.product_id} className="border-b last:border-0">
                  <td className="px-3 py-1.5">
                    <div className="font-mono text-[11px] text-muted-foreground tabular-nums">{l.sku_code}</div>
                    <div>{l.name}</div>
                  </td>
                  <td className="px-2 py-1.5 text-right align-bottom tabular-nums">
                    {l.qty}
                    {!l.sufficient && <div className="text-[10px] text-destructive">only {l.stock_qty}</div>}
                  </td>
                  <td className="px-3 py-1.5 text-right align-bottom tabular-nums">
                    <div className="text-[10px] text-muted-foreground">@ {formatIDR(l.unit_price)}</div>
                    {formatIDR(l.line_total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <dl className="space-y-1 border-t px-3 py-2.5 text-xs tabular-nums">
            <div className="flex justify-between text-muted-foreground">
              <dt>Subtotal</dt>
              <dd>{formatIDR(quote.subtotal)}</dd>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <dt>PPN {Math.round(quote.tax_rate * 100)}%</dt>
              <dd>{formatIDR(quote.tax)}</dd>
            </div>
            <div className="flex justify-between pt-1 text-sm font-semibold text-foreground">
              <dt>Total</dt>
              <dd>{formatIDR(quote.total)}</dd>
            </div>
          </dl>

          {quote.problems.length > 0 && (
            <div className="flex gap-2 border-t bg-destructive/5 px-3 py-2 text-xs text-destructive">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              <div>{quote.problems.join(" ")}</div>
            </div>
          )}
        </>
      )}

      <div className="flex items-center justify-between gap-2 border-t bg-muted/30 px-3 py-2">
        <span className="text-[11px] text-muted-foreground">Stock will be deducted on confirm.</span>
        <div className="flex gap-1.5">
          <Button
            variant="outline"
            size="xs"
            disabled={decided}
            onClick={() => {
              setDecided(true)
              onDeny()
            }}
          >
            <X />
            Cancel
          </Button>
          <Button
            size="xs"
            disabled={decided || !quote || "error" in quote || !quote.ok}
            onClick={() => {
              setDecided(true)
              onApprove()
            }}
          >
            <Check />
            Confirm
          </Button>
        </div>
      </div>
    </div>
  )
}

export function InvoiceCommittedCard({
  result,
}: {
  result: { order_id: string; order_number: string; invoice_number: string; total: number }
}) {
  return (
    <div className="rounded-lg border bg-background">
      <div className="flex items-center gap-2 border-b px-3 py-2 text-xs font-medium">
        <span className="grid size-4 place-items-center rounded-full bg-foreground text-background">
          <Check className="size-2.5" />
        </span>
        Order committed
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
