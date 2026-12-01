"use server"

import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { quoteOrder, type Quote } from "@/lib/data"
import { WALK_IN_LABEL } from "@/lib/format"
import { quickOrderInputSchema, resolveQuickOrder } from "@/lib/quick-order"

export type QuickOrderPreview =
  | { error: string }
  | { quote: Quote; customer: string; payment_method: string; pay_now: boolean }

/** Re-resolves + re-prices a pending quick_create_order from the DB so the card shows authoritative numbers. */
export async function previewQuickOrder(raw: unknown): Promise<QuickOrderPreview> {
  const parsed = quickOrderInputSchema.safeParse(raw)
  if (!parsed.success) return { error: "The agent produced an invalid order request." }
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) return { error: "Not authenticated" }
  const r = await resolveQuickOrder(supabase, parsed.data)
  if (!r.ok) return { error: r.message }
  return {
    quote: r.quote,
    customer: r.customer_label ?? WALK_IN_LABEL,
    payment_method: r.create.payment_method,
    pay_now: r.create.pay_now ?? false,
  }
}

export type StockPreview = { sku_code: string; name: string; stock_qty: number; unit: string } | { error: string }

/** Current stock for an approval card, read from the DB (not from what the model said). */
export async function previewStock(sku: unknown): Promise<StockPreview> {
  const parsed = z.string().trim().min(1).max(32).safeParse(sku)
  if (!parsed.success) return { error: "Invalid SKU." }
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return { error: "Not authenticated" }
  const { data, error } = await supabase
    .from("products")
    .select("sku_code, name, stock_qty, unit")
    .eq("sku_code", parsed.data.toUpperCase())
    .maybeSingle()
  if (error) return { error: "Could not load the product." }
  if (!data) return { error: `No product with SKU ${parsed.data}.` }
  return data
}

export type CancelPreview =
  | {
      order_number: string
      status: string
      total: number
      customer: string
      invoice_status: string | null
      lines: { sku_code: string; product_name: string; qty: number }[]
      cancellable: boolean
    }
  | { error: string }

/** Order details for the cancel_order approval card. */
export async function previewCancel(orderNumber: unknown): Promise<CancelPreview> {
  const parsed = z.string().trim().min(1).max(32).safeParse(orderNumber)
  if (!parsed.success) return { error: "Invalid order number." }
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return { error: "Not authenticated" }
  const { data, error } = await supabase
    .from("orders")
    .select(
      "order_number, status, total, customer:customers(name, company), invoice:invoices(status), items:order_items(sku_code, product_name, qty)"
    )
    .ilike("order_number", parsed.data.replace(/[\\%_]/g, (c) => "\\" + c))
    .maybeSingle()
  if (error) return { error: "Could not load the order." }
  if (!data) return { error: `No order ${parsed.data}.` }
  const o = data as unknown as {
    order_number: string
    status: string
    total: number
    customer: { name: string; company: string | null } | null
    invoice: { status: string }[] | { status: string } | null
    items: { sku_code: string; product_name: string; qty: number }[]
  }
  const inv = Array.isArray(o.invoice) ? o.invoice[0] : o.invoice
  return {
    order_number: o.order_number,
    status: o.status,
    total: o.total,
    customer: o.customer?.company ?? o.customer?.name ?? WALK_IN_LABEL,
    invoice_status: inv?.status ?? null,
    lines: o.items,
    cancellable: o.status === "pending" || o.status === "paid",
  }
}
