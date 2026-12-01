import "server-only"
import { createClient } from "@/lib/supabase/server"
import { TAX_RATE } from "@/lib/format"
import type { CustomerStats, OrderEvent, OrderRow, Product, StockLog } from "@/lib/types"

type Supabase = Awaited<ReturnType<typeof createClient>>

const ORDER_SELECT = `
  id, order_number, status, subtotal, tax, total, notes, created_at, payment_method,
  customer:customers(id, name, company),
  invoice:invoices(id, invoice_number, amount, status, issued_at, due_at, pdf_path),
  order_items(count)
`

type RawOrder = Omit<OrderRow, "item_count" | "invoice"> & {
  invoice: OrderRow["invoice"] | OrderRow["invoice"][]
  order_items: { count: number }[]
}

function normalizeOrder(o: RawOrder): OrderRow {
  const { order_items, invoice, ...rest } = o
  return {
    ...rest,
    invoice: Array.isArray(invoice) ? (invoice[0] ?? null) : invoice,
    item_count: order_items?.[0]?.count ?? 0,
  }
}

export async function getProducts(): Promise<Product[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.from("products").select("*").order("sku_code")
  if (error) throw new Error(error.message)
  return data as Product[]
}

export async function getStockLogs(limit = 200): Promise<StockLog[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("stock_logs")
    .select("*, product:products(sku_code, name)")
    .order("created_at", { ascending: false })
    .limit(limit)
  if (error) throw new Error(error.message)
  return data as StockLog[]
}

/** Server-side search: filters on name / email / company with ILIKE. */
export async function getCustomers(query?: string): Promise<CustomerStats[]> {
  const supabase = await createClient()
  let q = supabase.from("customer_stats").select("*").order("total_spend", { ascending: false })
  for (const f of tokenSearchFilters(query, ["name", "email", "company"])) q = q.or(f)
  const { data, error } = await q
  if (error) throw new Error(error.message)
  return data as CustomerStats[]
}

export async function getOrders(opts: { customerId?: string; limit?: number } = {}) {
  const supabase = await createClient()
  let q = supabase
    .from("orders")
    .select(ORDER_SELECT)
    .order("created_at", { ascending: false })
    .limit(opts.limit ?? 500)
  if (opts.customerId) q = q.eq("customer_id", opts.customerId)
  const { data, error } = await q
  if (error) throw new Error(error.message)
  return (data as unknown as RawOrder[]).map(normalizeOrder)
}

export async function getOrderDetail(supabase: Supabase, orderId: string) {
  const { data, error } = await supabase
    .from("orders")
    .select(
      `id, order_number, status, subtotal, tax, total, notes, created_at,
       customer:customers(*),
       invoice:invoices(*),
       items:order_items(id, sku_code, product_name, qty, unit_price, line_total)`
    )
    .eq("id", orderId)
    .single()
  if (error) throw new Error(error.message)
  return data as unknown as {
    id: string
    order_number: string
    status: string
    subtotal: number
    tax: number
    total: number
    notes: string | null
    created_at: string
    customer: {
      id: string
      name: string
      email: string | null
      phone: string | null
      company: string | null
      address: string | null
    } | null
    invoice:
      | { id: string; invoice_number: string; issued_at: string; due_at: string; status: string; pdf_path: string | null }
      | { id: string; invoice_number: string; issued_at: string; due_at: string; status: string; pdf_path: string | null }[]
      | null
    items: { id: string; sku_code: string; product_name: string; qty: number; unit_price: number; line_total: number }[]
  }
}

/** Strip characters that would break a PostgREST `or()` filter expression. */
export function sanitizeSearch(input?: string | null) {
  return (input ?? "").replace(/[%,()*\\:"']/g, " ").trim().slice(0, 80)
}

/**
 * Multi-word search: returns one PostgREST `or()` expression per word. Chain them with
 * `q = q.or(f)` for each — PostgREST ANDs separate `or()` calls, so every word must match
 * at least one column ("kopi gayo" finds "Kopi Arabika Gayo 1kg"). Max 6 words.
 */
export function tokenSearchFilters(input: string | null | undefined, columns: string[]): string[] {
  return sanitizeSearch(input)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6)
    .map((t) => columns.map((c) => `${c}.ilike.%${t}%`).join(","))
}

// ---------------------------------------------------------------------------
// Order quoting — shared by quick_create_order (approval gate, card, write) and the
// confirmation card. Prices always come from the database, never the model.
// ---------------------------------------------------------------------------

export type QuoteInput = {
  /** Omit for a walk-in sale. */
  customer_id?: string | null
  items: { product_id: string; qty: number }[]
}

export type Quote = {
  ok: boolean
  customer: { id: string; name: string; company: string | null } | null
  lines: {
    product_id: string
    sku_code: string
    name: string
    unit: string
    qty: number
    unit_price: number
    line_total: number
    stock_qty: number
    sufficient: boolean
  }[]
  subtotal: number
  tax_rate: number
  tax: number
  total: number
  problems: string[]
}

export async function quoteOrder(supabase: Supabase, input: QuoteInput): Promise<Quote> {
  const problems: string[] = []

  const merged = new Map<string, number>()
  for (const it of input.items) merged.set(it.product_id, (merged.get(it.product_id) ?? 0) + it.qty)

  const [{ data: customer }, { data: products }] = await Promise.all([
    input.customer_id
      ? supabase.from("customers").select("id, name, company").eq("id", input.customer_id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from("products")
      .select("id, sku_code, name, unit, sell_price, stock_qty")
      .in("id", [...merged.keys()]),
  ])

  if (input.customer_id && !customer) problems.push("Customer not found.")

  const lines: Quote["lines"] = []
  for (const [productId, qty] of merged) {
    const p = products?.find((x) => x.id === productId)
    if (!p) {
      problems.push(`Product ${productId} not found.`)
      continue
    }
    if (qty <= 0) problems.push(`Quantity for ${p.sku_code} must be positive.`)
    const sufficient = p.stock_qty >= qty
    if (!sufficient)
      problems.push(`Insufficient stock for ${p.name} (${p.sku_code}): requested ${qty}, available ${p.stock_qty}.`)
    const unitPrice = Number(p.sell_price)
    lines.push({
      product_id: p.id,
      sku_code: p.sku_code,
      name: p.name,
      unit: p.unit,
      qty,
      unit_price: unitPrice,
      line_total: unitPrice * qty,
      stock_qty: p.stock_qty,
      sufficient,
    })
  }

  const subtotal = lines.reduce((s, l) => s + l.line_total, 0)
  const tax = Math.round(subtotal * TAX_RATE * 100) / 100
  return {
    ok: problems.length === 0 && lines.length > 0,
    customer: customer ?? null,
    lines,
    subtotal,
    tax_rate: TAX_RATE,
    tax,
    total: subtotal + tax,
    problems,
  }
}

/** True when the signed-in user has the owner (atasan) role. */
export async function getIsOwner(): Promise<boolean> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("is_owner")
  if (error) return false
  return data === true
}

/** Cancellation / permanent-delete log. RLS returns rows only to owners. */
export async function getOrderEvents(limit = 200): Promise<OrderEvent[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("order_events")
    .select("id, order_id, order_number, event, from_status, reason, actor_email, created_at")
    .order("created_at", { ascending: false })
    .limit(limit)
  if (error) throw new Error(error.message)
  return data as OrderEvent[]
}
