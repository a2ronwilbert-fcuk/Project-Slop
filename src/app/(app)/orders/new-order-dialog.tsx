"use client"

import { useMemo, useState, useTransition } from "react"
import { Loader2, Plus, Sparkles, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { openAgent } from "@/components/agent/agent-events"
import { formatIDR, TAX_RATE, WALK_IN_LABEL } from "@/lib/format"
import { PAYMENT_LABELS, PAYMENT_METHODS, type PaymentMethod } from "@/lib/types"
import { createOrder } from "./actions"

export type OrderProduct = { id: string; sku_code: string; name: string; unit: string; sell_price: number; stock_qty: number }
export type OrderCustomer = { id: string; name: string; company: string | null }

const selectClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"

type Line = { key: number; product_id: string; qty: string }

/** "New order" (manual form) + "Ask agent". Both create orders through the same create_order RPC. */
export function NewOrderButton({ products, customers }: { products: OrderProduct[]; customers: OrderCustomer[] }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => openAgent("Buat order: ")}>
        <Sparkles />
        Ask agent
      </Button>
      <Button size="sm" onClick={() => setOpen(true)}>
        <Plus />
        Buat Order
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Buat Order</DialogTitle>
            <DialogDescription>Customer boleh kosong untuk penjualan walk-in.</DialogDescription>
          </DialogHeader>
          {/* Mounted only while open so every open starts from a clean form. */}
          {open && <OrderForm products={products} customers={customers} onDone={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </>
  )
}

function OrderForm({
  products,
  customers,
  onDone,
}: {
  products: OrderProduct[]
  customers: OrderCustomer[]
  onDone: () => void
}) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [customerId, setCustomerId] = useState("")
  const [method, setMethod] = useState<PaymentMethod>("cash")
  const [payNow, setPayNow] = useState(true)
  const [notes, setNotes] = useState("")
  const [lines, setLines] = useState<Line[]>([{ key: 0, product_id: "", qty: "1" }])
  const [nextKey, setNextKey] = useState(1)

  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products])
  const tempo = method === "tempo"
  const canPayNow = payNow && !tempo

  const parsed = lines.map((l) => ({ ...l, n: Number(l.qty), p: byId.get(l.product_id) }))
  const complete = parsed.filter((l) => l.p && Number.isInteger(l.n) && l.n > 0)
  const subtotal = complete.reduce((s, l) => s + Number(l.p!.sell_price) * l.n, 0)
  const tax = Math.round(subtotal * TAX_RATE * 100) / 100
  const stockProblem = complete.find((l) => l.n > l.p!.stock_qty)
  const valid = complete.length === parsed.length && complete.length > 0 && !stockProblem

  function update(key: number, patch: Partial<Line>) {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  }

  function submit() {
    setError(null)
    // Same product on two rows is fine: the RPC merges duplicate lines.
    startTransition(async () => {
      const res = await createOrder({
        customer_id: customerId || null,
        items: complete.map((l) => ({ product_id: l.product_id, qty: l.n })),
        payment_method: method,
        pay_now: canPayNow,
        notes: notes.trim() || undefined,
      })
      if (!res.ok) return setError(res.error)
      toast.success(
        `${res.order.order_number} ${res.order.status === "completed" ? "lunas & selesai" : "dibuat"} · ${formatIDR(res.order.total)}`
      )
      onDone()
    })
  }

  return (
    <div className="space-y-4">
      <div>
        <Label className="mb-1.5 text-xs text-muted-foreground">Customer (opsional)</Label>
        <select className={selectClass} value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
          <option value="">{WALK_IN_LABEL}</option>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.company ? `${c.company} — ${c.name}` : c.name}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-2">
        <Label className="text-xs text-muted-foreground">Produk</Label>
        {parsed.map((l) => (
          <div key={l.key} className="flex gap-2">
            <select
              className={selectClass}
              value={l.product_id}
              onChange={(e) => update(l.key, { product_id: e.target.value })}
              aria-label="Produk"
            >
              <option value="">Pilih produk…</option>
              {products.map((p) => (
                <option key={p.id} value={p.id} disabled={p.stock_qty <= 0}>
                  {p.sku_code} — {p.name} (stok {p.stock_qty})
                </option>
              ))}
            </select>
            <Input
              type="number"
              min={1}
              step={1}
              inputMode="numeric"
              className="w-20"
              value={l.qty}
              onChange={(e) => update(l.key, { qty: e.target.value })}
              aria-label="Qty"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={lines.length === 1}
              onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
              aria-label="Hapus baris"
            >
              <Trash2 />
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => {
            setLines((ls) => [...ls, { key: nextKey, product_id: "", qty: "1" }])
            setNextKey((k) => k + 1)
          }}
        >
          <Plus />
          Tambah produk
        </Button>
        {stockProblem && (
          <p className="text-xs text-destructive">
            Stok {stockProblem.p!.sku_code} hanya {stockProblem.p!.stock_qty}.
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label className="mb-1.5 text-xs text-muted-foreground">Metode bayar</Label>
          <select
            className={selectClass}
            value={method}
            onChange={(e) => {
              const m = e.target.value as PaymentMethod
              setMethod(m)
              if (m === "tempo") setPayNow(false)
            }}
          >
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {PAYMENT_LABELS[m]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-end">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4"
              checked={canPayNow}
              disabled={tempo}
              onChange={(e) => setPayNow(e.target.checked)}
            />
            Langsung Lunas &amp; Selesai
          </label>
        </div>
      </div>

      <div>
        <Label className="mb-1.5 text-xs text-muted-foreground">Catatan</Label>
        <Textarea rows={2} maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>

      <dl className="space-y-1 rounded-md border bg-muted/30 px-3 py-2.5 text-xs tabular-nums">
        <div className="flex justify-between text-muted-foreground">
          <dt>Subtotal</dt>
          <dd>{formatIDR(subtotal)}</dd>
        </div>
        <div className="flex justify-between text-muted-foreground">
          <dt>PPN {Math.round(TAX_RATE * 100)}%</dt>
          <dd>{formatIDR(tax)}</dd>
        </div>
        <div className="flex justify-between pt-1 text-sm font-semibold">
          <dt>Total</dt>
          <dd>{formatIDR(subtotal + tax)}</dd>
        </div>
        {canPayNow && <p className="pt-1 text-[11px] text-muted-foreground">Order dibuat langsung berstatus lunas &amp; selesai.</p>}
      </dl>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <DialogFooter>
        <Button variant="outline" onClick={onDone} disabled={pending}>
          Batal
        </Button>
        <Button onClick={submit} disabled={!valid || pending}>
          {pending && <Loader2 className="animate-spin" />}
          {canPayNow ? "Buat & Lunaskan" : "Buat Order"}
        </Button>
      </DialogFooter>
    </div>
  )
}
