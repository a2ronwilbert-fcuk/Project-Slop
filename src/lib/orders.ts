import "server-only"
import { z } from "zod"
import type { createClient } from "@/lib/supabase/server"
import { TAX_RATE } from "@/lib/format"
import { PAYMENT_METHODS } from "@/lib/types"

type Supabase = Awaited<ReturnType<typeof createClient>>

/** One schema + one RPC for every way of creating an order (manual form and AI chat). */
export const createOrderSchema = z
  .strictObject({
    customer_id: z.uuid().nullish(),
    items: z
      .array(
        z.strictObject({
          product_id: z.uuid(),
          qty: z.number().int().positive().max(1_000_000),
        })
      )
      .min(1)
      .max(50),
    payment_method: z.enum(PAYMENT_METHODS),
    /** Walk-in cash/QRIS: create as paid + completed in one step. Not allowed for tempo. */
    pay_now: z.boolean().default(false),
    notes: z.string().trim().max(300).optional(),
  })
  .refine((v) => !(v.pay_now && v.payment_method === "tempo"), {
    message: "Tempo orders can't be marked paid on creation.",
    path: ["pay_now"],
  })

export type CreateOrderInput = z.input<typeof createOrderSchema>

export type CreatedOrder = {
  order_id: string
  order_number: string
  invoice_id: string
  invoice_number: string
  subtotal: number
  tax: number
  total: number
  status: "pending" | "completed"
  payment_method: (typeof PAYMENT_METHODS)[number]
}

/** Calls public.create_order(): locks stock, deducts it, logs movements, creates order + invoice atomically. */
export async function createOrderRpc(supabase: Supabase, raw: CreateOrderInput): Promise<CreatedOrder> {
  const v = createOrderSchema.parse(raw)
  const { data, error } = await supabase.rpc("create_order", {
    p_items: v.items,
    p_payment_method: v.payment_method,
    p_pay_now: v.pay_now,
    p_customer_id: v.customer_id ?? null,
    p_tax_rate: TAX_RATE,
    p_notes: v.notes ?? null,
  })
  if (error) throw new Error(error.message)
  return data as CreatedOrder
}
