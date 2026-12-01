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
import { restockProduct, saveProduct } from "./actions"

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
              ? "Stock quantity changes go through Restock so every movement is logged."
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
          <Field label="Min. stock">
            <Input name="min_stock" type="number" min={0} defaultValue={product?.min_stock ?? 0} className="tabular-nums" required />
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
