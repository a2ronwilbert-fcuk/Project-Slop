import "server-only"
import { tool, type InferUITools } from "ai"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { tokenSearchFilters } from "@/lib/data"
import { createOrderRpc } from "@/lib/orders"
import { quickOrderInputSchema, resolveQuickOrder } from "@/lib/quick-order"
import { ORDER_STATUSES } from "@/lib/types"

type Supabase = Awaited<ReturnType<typeof createClient>>

/**
 * Every tool runs with the signed-in user's Supabase client, so RLS applies
 * exactly as it does in the UI.
 */
export function createErpTools(supabase: Supabase) {
  return {
    check_inventory: tool({
      description:
        "Look up products and stock levels. Search by SKU code, name or category. Use low_stock_only to list items at or below their minimum stock.",
      inputSchema: z.object({
        query: z.string().max(80).optional().describe("SKU code, product name or category fragment"),
        low_stock_only: z.boolean().optional(),
        limit: z.number().int().min(1).max(50).optional().describe("Max rows (default 15). Narrow the query instead of raising it."),
      }),
      execute: async ({ query, low_stock_only, limit }) => {
        // Each row costs model tokens (Groq free tier = 8k tokens/min), so default small.
        const max = limit ?? 15
        let q = supabase
          .from("products")
          .select("sku_code, name, category, stock_qty, min_stock, unit, sell_price, buy_price")
          .order("sku_code")
          .limit(low_stock_only ? 50 : max)
        for (const f of tokenSearchFilters(query, ["sku_code", "name", "category"])) q = q.or(f)
        const { data, error } = await q
        if (error) throw new Error(error.message)
        const rows = data.map((p) => ({ ...p, low_stock: p.stock_qty <= p.min_stock }))
        const result = low_stock_only ? rows.filter((r) => r.low_stock) : rows
        return {
          products: result.slice(0, max),
          // Tell the model when rows were cut so it narrows the query instead of guessing.
          truncated: result.length > max || (!low_stock_only && data.length === max),
        }
      },
    }),

    get_customer_spending: tool({
      description:
        "Get customers with lifetime spend (IDR, excl. cancelled orders), order count and last order date. Optionally filter by name, company or email. Sorted by spend, highest first.",
      inputSchema: z.object({
        query: z.string().optional(),
        limit: z.number().int().min(1).max(50).optional(),
      }),
      execute: async ({ query, limit }) => {
        let q = supabase
          .from("customer_stats")
          .select("id, name, company, email, order_count, total_spend, last_order_at")
          .order("total_spend", { ascending: false })
          .limit(limit ?? 20)
        for (const f of tokenSearchFilters(query, ["name", "company", "email"])) q = q.or(f)
        const { data, error } = await q
        if (error) throw new Error(error.message)
        return { customers: data }
      },
    }),

    get_orders: tool({
      description: "List recent sales orders with customer, status, total and invoice number.",
      inputSchema: z.object({
        status: z.enum(ORDER_STATUSES).optional(),
        customer_query: z.string().optional().describe("Customer name or company fragment"),
        limit: z.number().int().min(1).max(50).optional(),
      }),
      execute: async ({ status, customer_query, limit }) => {
        let q = supabase
          .from("orders")
          .select(
            "order_number, status, subtotal, tax, total, created_at, payment_method, customer:customers(name, company), invoice:invoices(invoice_number, status, pdf_path), order_items(sku_code, product_name, qty, line_total)"
          )
          .order("created_at", { ascending: false })
          .limit(limit ?? 10)
        if (status) q = q.eq("status", status)
        const customerFilters = tokenSearchFilters(customer_query, ["name", "company"])
        if (customerFilters.length) {
          // Filtering by customer: switch to an inner join so unrelated (and walk-in) orders drop out.
          q = supabase
            .from("orders")
            .select(
              "order_number, status, subtotal, tax, total, created_at, payment_method, customer:customers!inner(name, company), invoice:invoices(invoice_number, status, pdf_path), order_items(sku_code, product_name, qty, line_total)"
            )
            .order("created_at", { ascending: false })
            .limit(limit ?? 10)
          if (status) q = q.eq("status", status)
          for (const f of customerFilters) q = q.or(f, { referencedTable: "customers" })
        }
        const { data, error } = await q
        if (error) throw new Error(error.message)
        return { orders: data }
      },
    }),

    restock_product: tool({
      description:
        "Add INCOMING PURCHASE stock to a product (goods received from a supplier). qty must be > 0. NEVER use this to correct, set or reduce stock — use adjust_stock for opname, typo corrections, damaged or lost goods, and 'change/update stock to X'. Writes an audit entry to stock_logs. Use the exact SKU code; call check_inventory first if unsure.",
      inputSchema: z.strictObject({
        sku_code: z.string().min(1).max(32),
        qty: z.number().int().positive().max(1_000_000),
        note: z.string().max(200).optional(),
      }),
      execute: async ({ sku_code, qty, note }) => {
        const { data: product, error: findError } = await supabase
          .from("products")
          .select("id, sku_code, name")
          .eq("sku_code", sku_code.trim().toUpperCase())
          .maybeSingle()
        if (findError) throw new Error(findError.message)
        if (!product) throw new Error(`No product with SKU ${sku_code}. Use check_inventory to find the right code.`)

        const { data, error } = await supabase.rpc("restock_product", {
          p_product_id: product.id,
          p_qty: qty,
          p_note: note ?? "Restocked via AI agent",
        })
        if (error) throw new Error(error.message)
        return {
          sku_code: data.sku_code,
          name: data.name,
          added: qty,
          stock_qty: data.stock_qty,
          unit: data.unit,
          below_minimum: data.stock_qty <= data.min_stock,
        }
      },
    }),

    adjust_stock: tool({
      description:
        "Correct stock WITHOUT a purchase: stock opname (physical count), typo/input correction, damaged or lost goods. The user sees an approval card and must approve. `reason` is REQUIRED and must come from the user's own words — if they didn't give one, ask before calling; never invent one. Provide EXACTLY ONE of: `set_to` (the user wants stock changed/updated to a target number X, e.g. 'ubah stok jadi 50') or `change` (a signed difference, e.g. -3 for 3 damaged). Rejects results below 0. Use the exact SKU code; call check_inventory first if the product or its current stock is unclear. Never use restock_product for this.",
      inputSchema: z.strictObject({
        sku_code: z.string().min(1).max(32),
        set_to: z.number().int().min(0).max(1_000_000).optional().describe("Target stock level X (>= 0)"),
        change: z.number().int().min(-1_000_000).max(1_000_000).optional().describe("Signed stock difference"),
        reason: z.string().trim().min(3).max(200).describe("Why the stock is being adjusted (the user's reason)"),
      }),
      execute: async ({ sku_code, set_to, change, reason }) => {
        if ((set_to === undefined) === (change === undefined)) {
          throw new Error("Provide exactly one of set_to or change.")
        }
        const { data: product, error: findError } = await supabase
          .from("products")
          .select("id, sku_code, name, stock_qty")
          .eq("sku_code", sku_code.trim().toUpperCase())
          .maybeSingle()
        if (findError) throw new Error(findError.message)
        if (!product) throw new Error(`No product with SKU ${sku_code}. Use check_inventory to find the right code.`)

        // "update stock to X": the DB computes X − current under the row lock (CLAUDE.md stock rules),
        // so a concurrent sale/restock can't make the result differ from X.
        const { data, error } = await supabase.rpc("adjust_stock", {
          p_product_id: product.id,
          p_reason: reason,
          ...(set_to !== undefined ? { p_set_to: set_to } : { p_delta: change }),
        })
        if (error) throw new Error(error.message)
        if (set_to !== undefined && data.stock_qty === product.stock_qty) {
          return { sku_code: product.sku_code, name: product.name, unchanged: true, stock_qty: data.stock_qty }
        }
        return {
          sku_code: data.sku_code,
          name: data.name,
          stock_before: product.stock_qty,
          change: data.stock_qty - product.stock_qty,
          stock_qty: data.stock_qty,
          unit: data.unit,
          reason,
          below_minimum: data.stock_qty <= data.min_stock,
        }
      },
    }),

    quick_create_order: tool({
      description:
        "Create an order + invoice in ONE step. Give product names/SKUs and quantities, the payment method (cash, qris, transfer or tempo — ask the user if they didn't say) and OPTIONALLY a customer name: customers are NOT required, omit `customer` for a walk-in sale. Set pay_now=true when the buyer already paid (cash/QRIS/transfer): the order is then created paid + completed. Prices, stock and customer are resolved and checked on the server; the user sees an approval card and must approve. If a name is ambiguous or stock is short you get the reason back — relay it and ask.",
      inputSchema: quickOrderInputSchema,
      execute: async (input) => {
        const r = await resolveQuickOrder(supabase, input)
        if (!r.ok) throw new Error(r.message)
        const order = await createOrderRpc(supabase, r.create)
        return { ...order, customer: r.customer_label }
      },
    }),

    cancel_order: tool({
      description:
        "Cancel a sales order by its order number (e.g. from get_orders). Any order that is not already cancelled can be cancelled; cancelling returns the stock, voids the invoice and is recorded for the owner. `reason` is REQUIRED and must be the user's own words — ask if missing, never invent one. The user sees an approval card and must approve. Use this to undo a wrong order/invoice.",
      inputSchema: z.strictObject({
        order_number: z.string().trim().min(1).max(32),
        reason: z.string().trim().min(3).max(300).describe("Why the order is cancelled (the user's reason)"),
      }),
      execute: async ({ order_number, reason }) => {
        const { data: order, error: findError } = await supabase
          .from("orders")
          .select("id, order_number, status, total")
          .ilike("order_number", order_number.replace(/[\\%_]/g, (c) => "\\" + c))
          .maybeSingle()
        if (findError) throw new Error(findError.message)
        if (!order) throw new Error(`No order ${order_number}. Use get_orders to find the right number.`)

        const { error } = await supabase.rpc("update_order_status", {
          p_order_id: order.id,
          p_status: "cancelled",
          p_reason: reason,
        })
        if (error) throw new Error(error.message)
        return {
          order_number: order.order_number,
          previous_status: order.status,
          status: "cancelled" as const,
          total: order.total,
        }
      },
    }),
  }
}

export type ErpTools = ReturnType<typeof createErpTools>
export type ErpUITools = InferUITools<ErpTools>
