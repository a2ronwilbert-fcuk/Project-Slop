"use server"

import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { quoteOrder, type Quote } from "@/lib/data"

const input = z.object({
  customer_id: z.uuid(),
  items: z.array(z.object({ product_id: z.uuid(), qty: z.number().int().positive() })).min(1),
})

/**
 * Re-prices a pending confirm_invoice call from the database so the
 * confirmation card shows authoritative numbers — not what the model said.
 */
export async function previewInvoice(raw: unknown): Promise<Quote | { error: string }> {
  const parsed = input.safeParse(raw)
  if (!parsed.success) return { error: "The agent produced an invalid invoice request." }
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) return { error: "Not authenticated" }
  return quoteOrder(supabase, parsed.data)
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
    customer: o.customer?.company ?? o.customer?.name ?? "Unknown",
    invoice_status: inv?.status ?? null,
    lines: o.items,
    cancellable: o.status === "pending" || o.status === "paid",
  }
}
