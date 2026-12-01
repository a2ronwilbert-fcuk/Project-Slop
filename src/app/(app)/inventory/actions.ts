"use server"

import { refresh } from "next/cache"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string }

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
  buy_price: z.coerce.number().min(0),
  sell_price: z.coerce.number().min(0),
  stock_qty: z.coerce.number().int().min(0).optional(),
  min_stock: z.coerce.number().int().min(0),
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

  const { data, error } = await supabase
    .from("products")
    .insert({ ...fields, stock_qty: stock_qty ?? 0 })
    .select("id, stock_qty")
    .single()
  if (error) return { ok: false, error: friendly(error.message) }
  if (data.stock_qty > 0) {
    await supabase.from("stock_logs").insert({
      product_id: data.id,
      change_qty: data.stock_qty,
      qty_before: 0,
      qty_after: data.stock_qty,
      reason: "initial",
      note: "Opening balance",
    })
  }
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

function friendly(msg: string) {
  if (msg.includes("products_sku_code_key")) return "That SKU code already exists."
  return msg
}
