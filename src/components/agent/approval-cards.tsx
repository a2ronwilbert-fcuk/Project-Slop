"use client"

import { useEffect, useState, type ReactNode } from "react"
import { AlertTriangle, Check, Loader2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  previewCancel,
  previewQuickOrder,
  previewStock,
  type CancelPreview,
  type QuickOrderPreview,
  type StockPreview,
} from "@/lib/agent/actions"
import { formatIDR } from "@/lib/format"
import { PAYMENT_LABELS, type PaymentMethod } from "@/lib/types"
import type { QuickOrderInput } from "@/lib/quick-order"

/** Shared frame: title, body, and Cancel / Confirm buttons that lock after one click. */
function ApprovalShell({
  title,
  note,
  canApprove,
  onApprove,
  onDeny,
  children,
}: {
  title: string
  note: string
  canApprove: boolean
  onApprove: () => void
  onDeny: () => void
  children: ReactNode
}) {
  const [decided, setDecided] = useState(false)
  return (
    <div className="overflow-hidden rounded-lg border bg-background">
      <div className="flex items-center justify-between border-b px-3 py-2">
        <span className="text-xs font-medium">{title}</span>
        <span className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">Needs approval</span>
      </div>
      {children}
      <div className="flex items-center justify-between gap-2 border-t bg-muted/30 px-3 py-2">
        <span className="text-[11px] text-muted-foreground">{note}</span>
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
            disabled={decided || !canApprove}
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

function Loading() {
  return (
    <div className="flex h-16 items-center justify-center text-muted-foreground">
      <Loader2 className="size-4 animate-spin" />
    </div>
  )
}

function Problem({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-2 border-t bg-destructive/5 px-3 py-2 text-xs text-destructive">
      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
      <div>{children}</div>
    </div>
  )
}

type StockInput =
  | { kind: "restock"; sku_code: string; qty: number; note?: string }
  | { kind: "adjust"; sku_code: string; set_to?: number; change?: number; reason: string }

/** Approval card for restock_product / adjust_stock. Current stock comes from the DB, not the model. */
export function StockApprovalCard({
  input,
  onApprove,
  onDeny,
}: {
  input: StockInput
  onApprove: () => void
  onDeny: () => void
}) {
  const [product, setProduct] = useState<StockPreview | null>(null)
  useEffect(() => {
    let cancelled = false
    previewStock(input.sku_code).then((p) => !cancelled && setProduct(p))
    return () => {
      cancelled = true
    }
  }, [input.sku_code])

  const current = product && !("error" in product) ? product : null
  let next: number | null = null
  if (current) {
    if (input.kind === "restock") next = current.stock_qty + input.qty
    else if (input.set_to !== undefined) next = input.set_to
    else if (input.change !== undefined) next = current.stock_qty + input.change
  }
  const negative = next !== null && next < 0
  const unchanged = input.kind === "adjust" && current && next === current.stock_qty

  return (
    <ApprovalShell
      title={input.kind === "restock" ? "Confirm restock (purchase)" : "Confirm stock adjustment"}
      note="Stock changes are logged."
      canApprove={!!current && !negative && !unchanged}
      onApprove={onApprove}
      onDeny={onDeny}
    >
      {!product ? (
        <Loading />
      ) : "error" in product ? (
        <Problem>{product.error}</Problem>
      ) : (
        <dl className="space-y-1.5 px-3 py-3 text-xs">
          <div>
            <div className="font-mono text-[11px] text-muted-foreground tabular-nums">{product.sku_code}</div>
            <div className="text-sm font-medium">{product.name}</div>
          </div>
          <div className="flex justify-between tabular-nums">
            <dt className="text-muted-foreground">Stock</dt>
            <dd>
              {product.stock_qty} → <span className="font-semibold">{next}</span> {product.unit}
            </dd>
          </div>
          {input.kind === "restock" ? (
            <div className="flex justify-between tabular-nums">
              <dt className="text-muted-foreground">Received</dt>
              <dd>+{input.qty}</dd>
            </div>
          ) : (
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Reason</dt>
              <dd className="text-right">{input.reason}</dd>
            </div>
          )}
        </dl>
      )}
      {negative && <Problem>That would make stock negative.</Problem>}
      {unchanged && <Problem>Stock is already at that level — nothing to adjust.</Problem>}
    </ApprovalShell>
  )
}

/** Approval card for cancel_order. */
export function CancelOrderCard({
  orderNumber,
  reason,
  onApprove,
  onDeny,
}: {
  orderNumber: string
  reason: string
  onApprove: () => void
  onDeny: () => void
}) {
  const [order, setOrder] = useState<CancelPreview | null>(null)
  useEffect(() => {
    let cancelled = false
    previewCancel(orderNumber).then((o) => !cancelled && setOrder(o))
    return () => {
      cancelled = true
    }
  }, [orderNumber])

  const ok = !!order && !("error" in order) && order.cancellable

  return (
    <ApprovalShell
      title="Confirm order cancellation"
      note="Stock is returned, the invoice voided, the reason recorded."
      canApprove={ok}
      onApprove={onApprove}
      onDeny={onDeny}
    >
      {!order ? (
        <Loading />
      ) : "error" in order ? (
        <Problem>{order.error}</Problem>
      ) : (
        <>
          <div className="flex items-start justify-between px-3 py-3 text-xs">
            <div>
              <div className="font-mono text-[11.5px] tabular-nums">{order.order_number}</div>
              <div className="text-sm font-medium">{order.customer}</div>
              <div className="text-muted-foreground capitalize">{order.status}</div>
            </div>
            <div className="text-right tabular-nums">
              <div className="text-muted-foreground">Total</div>
              <div className="font-medium">{formatIDR(order.total)}</div>
            </div>
          </div>
          <ul className="space-y-0.5 border-t px-3 py-2 text-xs">
            {order.lines.map((l, i) => (
              <li key={i} className="flex justify-between tabular-nums">
                <span>
                  <span className="font-mono text-[11px] text-muted-foreground">{l.sku_code}</span> {l.product_name}
                </span>
                <span className="text-muted-foreground">+{l.qty} back</span>
              </li>
            ))}
          </ul>
          <div className="flex justify-between gap-3 border-t px-3 py-2 text-xs">
            <span className="text-muted-foreground">Reason</span>
            <span className="text-right">{reason}</span>
          </div>
          {!order.cancellable && <Problem>This order is already cancelled.</Problem>}
        </>
      )}
    </ApprovalShell>
  )
}

/** Approval card for quick_create_order. Names, prices and stock are resolved from the DB, not the model. */
export function QuickOrderCard({
  input,
  onApprove,
  onDeny,
}: {
  input: QuickOrderInput
  onApprove: () => void
  onDeny: () => void
}) {
  const [preview, setPreview] = useState<QuickOrderPreview | null>(null)
  const inputKey = JSON.stringify(input)
  useEffect(() => {
    let cancelled = false
    previewQuickOrder(JSON.parse(inputKey)).then((p) => !cancelled && setPreview(p))
    return () => {
      cancelled = true
    }
  }, [inputKey])

  const ok = !!preview && !("error" in preview)

  return (
    <ApprovalShell
      title="Confirm order & invoice"
      note={ok && preview.pay_now ? "Paid + completed immediately. Stock is deducted." : "Stock will be deducted on confirm."}
      canApprove={ok}
      onApprove={onApprove}
      onDeny={onDeny}
    >
      {!preview ? (
        <Loading />
      ) : "error" in preview ? (
        <Problem>{preview.error}</Problem>
      ) : (
        <>
          <div className="flex items-start justify-between px-3 pt-3 text-xs">
            <div>
              <div className="text-[11px] text-muted-foreground">Bill to</div>
              <div className="text-sm font-medium">{preview.customer}</div>
            </div>
            <div className="text-right">
              <div className="text-[11px] text-muted-foreground">Payment</div>
              <div className="font-medium">{PAYMENT_LABELS[preview.payment_method as PaymentMethod]}</div>
              {preview.pay_now && <div className="text-[10px] tracking-wide text-muted-foreground uppercase">Lunas &amp; selesai</div>}
            </div>
          </div>
          <table className="mt-3 w-full text-xs">
            <tbody>
              {preview.quote.lines.map((l) => (
                <tr key={l.product_id} className="border-y last:border-b-0">
                  <td className="px-3 py-1.5">
                    <div className="font-mono text-[11px] text-muted-foreground tabular-nums">{l.sku_code}</div>
                    <div>{l.name}</div>
                  </td>
                  <td className="px-2 py-1.5 text-right align-bottom tabular-nums">{l.qty}</td>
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
              <dd>{formatIDR(preview.quote.subtotal)}</dd>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <dt>PPN {Math.round(preview.quote.tax_rate * 100)}%</dt>
              <dd>{formatIDR(preview.quote.tax)}</dd>
            </div>
            <div className="flex justify-between pt-1 text-sm font-semibold text-foreground">
              <dt>Total</dt>
              <dd>{formatIDR(preview.quote.total)}</dd>
            </div>
          </dl>
        </>
      )}
    </ApprovalShell>
  )
}
