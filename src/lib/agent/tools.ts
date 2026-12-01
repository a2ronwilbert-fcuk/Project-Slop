import "server-only"
import { tool, type InferUITools } from "ai"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { quoteOrder, sanitizeSearch } from "@/lib/data"
import { TAX_RATE } from "@/lib/format"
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
        query: z.string().optional().describe("SKU code, product name or category fragment"),
        low_stock_only: z.boolean().optional(),
      }),
      execute: async ({ query, low_stock_only }) => {
        let q = supabase
          .from("products")
          .select("sku_code, name, category, stock_qty, min_stock, unit, sell_price, buy_price")
          .order("sku_code")
          .limit(50)
        const term = sanitizeSearch(query)
        if (term) q = q.or(`sku_code.ilike.%${term}%,name.ilike.%${term}%,category.ilike.%${term}%`)
        const { data, error } = await q
        if (error) throw new Error(error.message)
        const rows = data.map((p) => ({ ...p, low_stock: p.stock_qty <= p.min_stock }))
        return { products: low_stock_only ? rows.filter((r) => r.low_stock) : rows }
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
        const term = sanitizeSearch(query)
        if (term) q = q.or(`name.ilike.%${term}%,company.ilike.%${term}%,email.ilike.%${term}%`)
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
            "order_number, status, subtotal, tax, total, created_at, customer:customers!inner(name, company), invoice:invoices(invoice_number, status, pdf_path), order_items(sku_code, product_name, qty, line_total)"
          )
          .order("created_at", { ascending: false })
          .limit(limit ?? 10)
        if (status) q = q.eq("status", status)
        const term = sanitizeSearch(customer_query)
        if (term) q = q.or(`name.ilike.%${term}%,company.ilike.%${term}%`, { referencedTable: "customers" })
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
          .ilike("sku_code", sanitizeSearch(sku_code))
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
        "Correct stock WITHOUT a purchase: stock opname (physical count), typo/input correction, damaged or lost goods. A reason is REQUIRED — if the user didn't give one, ask before calling. Provide EXACTLY ONE of: `set_to` (the user wants stock changed/updated to a target number X, e.g. 'ubah stok jadi 50') or `change` (a signed difference, e.g. -3 for 3 damaged). Rejects results below 0. Use the exact SKU code; call check_inventory first if the product or its current stock is unclear. Never use restock_product for this.",
      inputSchema: z.strictObject({
        sku_code: z.string().min(1).max(32),
        set_to: z.number().int().min(0).max(1_000_000).optional().describe("Target stock level X (>= 0)"),
        change: z.number().int().min(-1_000_000).max(1_000_000).optional().describe("Signed stock difference"),
        reason: z.string().trim().min(3).max(200).describe("Why the stock is being adjusted"),
      }),
      execute: async ({ sku_code, set_to, change, reason }) => {
        if ((set_to === undefined) === (change === undefined)) {
          throw new Error("Provide exactly one of set_to or change.")
        }
        const { data: product, error: findError } = await supabase
          .from("products")
          .select("id, sku_code, name, stock_qty")
          .ilike("sku_code", sanitizeSearch(sku_code))
          .maybeSingle()
        if (findError) throw new Error(findError.message)
        if (!product) throw new Error(`No product with SKU ${sku_code}. Use check_inventory to find the right code.`)

        // "update stock to X" → delta = X − current_stock (CLAUDE.md stock rules).
        const delta = set_to !== undefined ? set_to - product.stock_qty : change!
        if (delta === 0) {
          return { sku_code: product.sku_code, name: product.name, unchanged: true, stock_qty: product.stock_qty }
        }

        const { data, error } = await supabase.rpc("adjust_stock", {
          p_product_id: product.id,
          p_delta: delta,
          p_reason: reason,
        })
        if (error) throw new Error(error.message)
        return {
          sku_code: data.sku_code,
          name: data.name,
          stock_before: product.stock_qty,
          change: delta,
          stock_qty: data.stock_qty,
          unit: data.unit,
          reason,
          below_minimum: data.stock_qty <= data.min_stock,
        }
      },
    }),

    prepare_invoice: tool({
      description:
        "Step 1 of invoicing. Resolves the customer and products, checks stock and prices a draft order (PPN 11%). Writes NOTHING. If it returns ready=true, call confirm_invoice with exactly `confirm_input`. If it returns candidates, ask the user to choose.",
      inputSchema: z.object({
        customer: z.string().describe("Customer name, company or email"),
        items: z
          .array(
            z.object({
              product: z.string().describe("SKU code (preferred) or product name"),
              qty: z.number().int().positive(),
            })
          )
          .min(1),
        notes: z.string().max(300).optional(),
      }),
      execute: async ({ customer, items, notes }) => {
        // Resolve customer
        const term = sanitizeSearch(customer)
        const { data: customers, error: cErr } = await supabase
          .from("customers")
          .select("id, name, company, email")
          .or(`name.ilike.%${term}%,company.ilike.%${term}%,email.ilike.%${term}%`)
          .limit(5)
        if (cErr) throw new Error(cErr.message)
        if (!customers.length) return { ready: false, error: `No customer matches "${customer}".` }
        const exact = customers.filter(
          (c) => [c.name, c.company, c.email].some((v) => v?.toLowerCase() === customer.toLowerCase())
        )
        if (customers.length > 1 && exact.length !== 1)
          return { ready: false, error: "Customer is ambiguous.", customer_candidates: customers }
        const cust = exact[0] ?? customers[0]

        // Resolve products
        const resolved: { product_id: string; qty: number }[] = []
        const unresolved: { product: string; candidates: { sku_code: string; name: string }[] }[] = []
        for (const it of items) {
          const t = sanitizeSearch(it.product)
          const { data: matches, error } = await supabase
            .from("products")
            .select("id, sku_code, name")
            .or(`sku_code.ilike.${t},name.ilike.%${t}%,sku_code.ilike.%${t}%`)
            .limit(5)
          if (error) throw new Error(error.message)
          const bySku = matches.find((m) => m.sku_code.toLowerCase() === it.product.toLowerCase())
          const pick = bySku ?? (matches.length === 1 ? matches[0] : undefined)
          if (pick) resolved.push({ product_id: pick.id, qty: it.qty })
          else unresolved.push({ product: it.product, candidates: matches.map(({ sku_code, name }) => ({ sku_code, name })) })
        }
        if (unresolved.length) return { ready: false, error: "Some products could not be resolved.", unresolved }

        const confirm_input = { customer_id: cust.id, items: resolved, notes }
        const quote = await quoteOrder(supabase, confirm_input)
        return {
          ready: quote.ok,
          problems: quote.problems,
          customer: quote.customer,
          lines: quote.lines.map(({ sku_code, name, qty, unit, unit_price, line_total, stock_qty }) => ({
            sku_code,
            name,
            qty,
            unit,
            unit_price,
            line_total,
            stock_available: stock_qty,
          })),
          subtotal: quote.subtotal,
          tax: quote.tax,
          total: quote.total,
          confirm_input: quote.ok ? confirm_input : undefined,
        }
      },
    }),

    confirm_invoice: tool({
      description:
        "Step 2 of invoicing. Commits the order + invoice atomically (locks stock, deducts it, logs movements). The user sees a confirmation card and must approve. Only call with the `confirm_input` returned by prepare_invoice.",
      inputSchema: z.object({
        customer_id: z.uuid(),
        items: z.array(z.object({ product_id: z.uuid(), qty: z.number().int().positive() })).min(1),
        notes: z.string().max(300).optional(),
      }),
      execute: async ({ customer_id, items, notes }) => {
        const { data, error } = await supabase.rpc("commit_order_and_invoice", {
          p_customer_id: customer_id,
          p_items: items,
          p_tax_rate: TAX_RATE,
          p_notes: notes ?? null,
        })
        if (error) throw new Error(error.message)
        return data as {
          order_id: string
          order_number: string
          invoice_id: string
          invoice_number: string
          subtotal: number
          tax: number
          total: number
        }
      },
    }),
  }
}

export type ErpTools = ReturnType<typeof createErpTools>
export type ErpUITools = InferUITools<ErpTools>
