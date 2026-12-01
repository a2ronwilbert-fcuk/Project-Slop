"use server"

import { refresh } from "next/cache"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string }

// z.coerce.number() turns "", "  " and null into 0 — a silent write of 0. Reject those as NaN instead.
const blankToNaN = (v: unknown) => (v === null || (typeof v === "string" && v.trim() === "") ? NaN : v)
const num = <T extends z.ZodType>(schema: T) => z.preprocess(blankToNaN, schema)

const productSchema = z.object({
  id: z.uuid().optional(),
  sku_code: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .transform((s) => s.toUpperCase()),
  name: z.string().trim().min(1, "Name is required").max(120),
  category: z.string().trim().min(1, "Category is required").max(60),
  unit: z.string().trim().min(1).max(20),
  buy_price: num(z.coerce.number("Enter a number").min(0)),
  sell_price: num(z.coerce.number("Enter a number").min(0)),
  stock_qty: num(z.coerce.number("Enter a number").int().min(0)).optional(),
  min_stock: num(z.coerce.number("Enter a number").int().min(0)),
})

async function authedClient() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) throw new Error("Not authenticated")
  return supabase
}

export async function saveProduct(input: z.input<typeof productSchema>): Promise<ActionResult> {
  const parsed = productSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" }
  const supabase = await authedClient()
  const { id, stock_qty, ...fields } = parsed.data

  if (id) {
    // Stock is never edited directly — only via restock / sales so the audit log stays complete.
    const { error } = await supabase.from("products").update(fields).eq("id", id)
    if (error) return { ok: false, error: friendly(error.message) }
    refresh()
    return { ok: true, message: `Updated ${fields.sku_code}` }
  }

  // Opening-balance stock_logs entry is written by the products_log_initial_stock DB trigger.
  const { error } = await supabase.from("products").insert({ ...fields, stock_qty: stock_qty ?? 0 })
  if (error) return { ok: false, error: friendly(error.message) }
  refresh()
  return { ok: true, message: `Created ${fields.sku_code}` }
}

const restockSchema = z.object({
  product_id: z.uuid(),
  qty: z.coerce.number().int().positive("Quantity must be at least 1").max(1_000_000),
  note: z.string().trim().max(200).optional(),
})

export async function restockProduct(input: z.input<typeof restockSchema>): Promise<ActionResult> {
  const parsed = restockSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" }
  const supabase = await authedClient()
  const { data, error } = await supabase.rpc("restock_product", {
    p_product_id: parsed.data.product_id,
    p_qty: parsed.data.qty,
    p_note: parsed.data.note || null,
  })
  if (error) return { ok: false, error: error.message }
  refresh()
  return { ok: true, message: `${data.sku_code} restocked +${parsed.data.qty} → ${data.stock_qty}` }
}

const adjustSchema = z.strictObject({
  product_id: z.uuid(),
  mode: z.enum(["set", "change"]),
  value: num(
    z.coerce
      .number("Enter a number")
      .int("Whole numbers only")
      .min(-1_000_000)
      .max(1_000_000),
  ),
  reason: z.string().trim().min(3, "A reason is required (at least 3 characters)").max(200),
})

/**
 * Stock opname / correction / damaged or lost goods — the UI counterpart of the agent's
 * adjust_stock tool. `set` = "make stock exactly N" (delta = N − current), `change` = signed delta.
 * The DB function enforces reason, row lock and stock >= 0; this validates early for good messages.
 */
export async function adjustStock(input: z.input<typeof adjustSchema>): Promise<ActionResult> {
  const parsed = adjustSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" }
  const { product_id, mode, value, reason } = parsed.data
  if (mode === "set" && value < 0) return { ok: false, error: "Stock can't be set below 0." }

  const supabase = await authedClient()
  const { data: current, error: readError } = await supabase
    .from("products")
    .select("stock_qty, sku_code")
    .eq("id", product_id)
    .single()
  if (readError || !current) return { ok: false, error: "Product not found." }

  // Early, friendly checks against the stock we just read. The DB re-checks under its row lock, and in
  // "set" mode it computes the delta itself (p_set_to), so the result is exactly `value` even if the
  // stock moved between this read and the write.
  const preDelta = mode === "set" ? value - current.stock_qty : value
  if (preDelta === 0) return { ok: false, error: `Stock is already ${current.stock_qty}. Nothing to adjust.` }
  if (current.stock_qty + preDelta < 0)
    return { ok: false, error: `That would make stock negative (on hand ${current.stock_qty}, change ${preDelta}).` }

  const { data, error } = await supabase.rpc("adjust_stock", {
    p_product_id: product_id,
    p_reason: reason,
    ...(mode === "set" ? { p_set_to: value } : { p_delta: value }),
  })
  if (error) return { ok: false, error: error.message }
  refresh()
  const actual = data.stock_qty - current.stock_qty
  return {
    ok: true,
    message: `${data.sku_code} adjusted ${actual > 0 ? "+" : ""}${actual} → ${data.stock_qty}${
      mode === "set" && actual !== preDelta ? " (stock changed while saving; now exactly the target)" : ""
    }`,
  }
}

function friendly(msg: string) {
  if (msg.includes("products_sku_code_key")) return "That SKU code already exists."
  return msg
}
