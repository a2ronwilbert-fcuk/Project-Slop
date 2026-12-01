"use client"

import { useState, useTransition } from "react"
import { Loader2, Plus } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { Product } from "@/lib/types"
import { cn } from "@/lib/utils"
import { adjustStock, restockProduct, saveProduct } from "./actions"

const CATEGORIES = ["Beverages", "Food", "Packaging", "Equipment", "General"]

export function ProductDialogTrigger() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        <Plus />
        Add product
      </Button>
      <ProductDialog open={open} onOpenChange={setOpen} />
    </>
  )
}

export function ProductDialog({
  product,
  open,
  onOpenChange,
}: {
  product?: Product | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const editing = Boolean(product)

  function onSubmit(formData: FormData) {
    setError(null)
    const values = Object.fromEntries(formData) as Record<string, string>
    startTransition(async () => {
      const res = await saveProduct({
        id: product?.id,
        sku_code: values.sku_code,
        name: values.name,
        category: values.category,
        unit: values.unit,
        buy_price: values.buy_price,
        sell_price: values.sell_price,
        min_stock: values.min_stock,
        stock_qty: editing ? undefined : values.stock_qty,
      })
      if (!res.ok) return setError(res.error)
      toast.success(res.message)
      onOpenChange(false)
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? `Edit ${product!.sku_code}` : "New product"}</DialogTitle>
          <DialogDescription>
            {editing
              ? "Stock quantity changes go through Restock (purchases) or Adjust stock (corrections) so every movement is logged."
              : "Opening stock is recorded in the audit log."}
          </DialogDescription>
        </DialogHeader>
        <form action={onSubmit} key={product?.id ?? "new"} className="grid grid-cols-2 gap-3">
          <Field label="SKU code" className="col-span-1">
            <Input
              name="sku_code"
              defaultValue={product?.sku_code}
              placeholder="BRG-ARB-011"
              className="font-mono uppercase"
              required
            />
          </Field>
          <Field label="Category">
            <Input name="category" list="categories" defaultValue={product?.category ?? "General"} required />
            <datalist id="categories">
              {CATEGORIES.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
          <Field label="Name" className="col-span-2">
            <Input name="name" defaultValue={product?.name} required />
          </Field>
          <Field label="Buy price (Rp)">
            <Input name="buy_price" type="number" min={0} step="any" defaultValue={product?.buy_price ?? ""} className="tabular-nums" required />
          </Field>
          <Field label="Sell price (Rp)">
            <Input name="sell_price" type="number" min={0} step="any" defaultValue={product?.sell_price ?? ""} className="tabular-nums" required />
          </Field>
          {!editing && (
            <Field label="Opening stock">
              <Input name="stock_qty" type="number" min={0} defaultValue={0} className="tabular-nums" />
            </Field>
          )}
          <Field label="Min. stock (reorder level)">
            <Input name="min_stock" type="number" min={0} defaultValue={product?.min_stock ?? 0} className="tabular-nums" required />
            <p className="mt-1 text-[11px] text-muted-foreground">
              Shows “Low stock” when on hand is at or below this number. 0 = never warn.
            </p>
          </Field>
          <Field label="Unit">
            <Input name="unit" defaultValue={product?.unit ?? "pcs"} required />
          </Field>

          {error && <p className="col-span-2 text-sm text-destructive">{error}</p>}

          <DialogFooter className="col-span-2 mt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              {editing ? "Save changes" : "Create product"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function RestockDialog({
  product,
  open,
  onOpenChange,
}: {
  product: Product | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [qty, setQty] = useState("")

  if (!product) return null
  const after = product.stock_qty + (Number(qty) || 0)

  function onSubmit(formData: FormData) {
    setError(null)
    startTransition(async () => {
      const res = await restockProduct({
        product_id: product!.id,
        qty: String(formData.get("qty")),
        note: String(formData.get("note") ?? ""),
      })
      if (!res.ok) return setError(res.error)
      toast.success(res.message)
      setQty("")
      onOpenChange(false)
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Restock</DialogTitle>
          <DialogDescription>
            <span className="font-mono tabular-nums">{product.sku_code}</span> · {product.name}
          </DialogDescription>
        </DialogHeader>
        <form action={onSubmit} className="space-y-3">
          <div className="grid grid-cols-3 rounded-md border font-mono text-xs tabular-nums">
            <div className="p-2.5">
              <div className="text-muted-foreground">On hand</div>
              <div className="mt-0.5 text-sm">{product.stock_qty}</div>
            </div>
            <div className="border-x p-2.5">
              <div className="text-muted-foreground">Adding</div>
              <div className="mt-0.5 text-sm">+{Number(qty) || 0}</div>
            </div>
            <div className="p-2.5">
              <div className="text-muted-foreground">After</div>
              <div className="mt-0.5 text-sm">
                {after} {product.unit}
              </div>
            </div>
          </div>
          <Field label={`Quantity (${product.unit})`}>
            <Input
              name="qty"
              type="number"
              min={1}
              required
              autoFocus
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="tabular-nums"
            />
          </Field>
          <Field label="Note">
            <Input name="note" placeholder="PO-1042 from supplier" />
          </Field>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              Restock
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const ADJUST_REASONS = ["Stock count (opname)", "Input correction", "Damaged", "Lost"]

/** Correct stock without a purchase: set an exact count, or add/remove a difference. Always logged. */
export function AdjustStockDialog({
  product,
  open,
  onOpenChange,
}: {
  product: Product | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  // Mounted fresh on every open (and per product), so mode/value/reason can never carry over
  // from a previous adjustment — a stale "Add / remove" value applied in "Set" mode would write
  // the wrong stock figure.
  if (!open || !product) return null
  return <AdjustStockForm key={product.id} product={product} onOpenChange={onOpenChange} />
}

function AdjustStockForm({
  product,
  onOpenChange,
}: {
  product: Product
  onOpenChange: (open: boolean) => void
}) {
  const open = true
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [mode, setMode] = useState<"set" | "change">("set")
  const [value, setValue] = useState("")
  const [reason, setReason] = useState("")

  const n = value.trim() === "" ? null : Number(value)
  const valid = n !== null && Number.isInteger(n)
  const delta = !valid ? 0 : mode === "set" ? n - product.stock_qty : n
  const after = product.stock_qty + delta
  const negative = valid && after < 0
  const canSubmit = valid && delta !== 0 && !negative && reason.trim().length >= 3 && !pending

  function onSubmit() {
    setError(null)
    startTransition(async () => {
      const res = await adjustStock({ product_id: product.id, mode, value: String(value), reason })
      if (!res.ok) return setError(res.error)
      toast.success(res.message)
      onOpenChange(false)
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Adjust stock</DialogTitle>
          <DialogDescription>
            <span className="font-mono tabular-nums">{product.sku_code}</span> · {product.name}. For counts,
            typos, damaged or lost goods. Use Restock for purchases.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (canSubmit) onSubmit()
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-1 rounded-md border p-1 text-xs">
            {(
              [
                ["set", "Set to exact number"],
                ["change", "Add / remove"],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMode(m)
                  setValue("")
                }}
                className={cn(
                  "rounded px-2 py-1.5 font-medium",
                  mode === m ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted"
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 rounded-md border font-mono text-xs tabular-nums">
            <div className="p-2.5">
              <div className="text-muted-foreground">On hand</div>
              <div className="mt-0.5 text-sm">{product.stock_qty}</div>
            </div>
            <div className="border-x p-2.5">
              <div className="text-muted-foreground">Change</div>
              <div className="mt-0.5 text-sm">
                {delta > 0 ? "+" : ""}
                {delta}
              </div>
            </div>
            <div className="p-2.5">
              <div className="text-muted-foreground">After</div>
              <div className={cn("mt-0.5 text-sm", negative && "text-destructive")}>
                {valid ? after : "—"} {product.unit}
              </div>
            </div>
          </div>
          <Field label={mode === "set" ? `New stock (${product.unit})` : `Difference (${product.unit}) — negative removes`}>
            <Input
              type="number"
              step={1}
              required
              autoFocus
              value={value}
              min={mode === "set" ? 0 : undefined}
              onChange={(e) => setValue(e.target.value)}
              placeholder={mode === "set" ? "e.g. 50" : "e.g. -3"}
              className="tabular-nums"
            />
          </Field>
          {negative && <p className="text-sm text-destructive">Stock can't go below 0.</p>}
          <Field label="Reason (required)">
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why is it being corrected?" maxLength={200} />
            <div className="mt-1.5 flex flex-wrap gap-1">
              {ADJUST_REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReason(r)}
                  className="rounded border px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-muted"
                >
                  {r}
                </button>
              ))}
            </div>
          </Field>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              {pending && <Loader2 className="animate-spin" />}
              Apply adjustment
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function Field({
  label,
  className,
  children,
}: {
  label: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={className}>
      <Label className="mb-1.5 text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  )
}
