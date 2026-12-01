import "server-only"
import { z } from "zod"
import type { createClient } from "@/lib/supabase/server"
import { quoteOrder, tokenSearchFilters, type Quote } from "@/lib/data"
import { createOrderSchema, type CreateOrderInput } from "@/lib/orders"
import { PAYMENT_METHODS } from "@/lib/types"

type Supabase = Awaited<ReturnType<typeof createClient>>

/** What the model sends to quick_create_order: names/SKUs, not ids. */
export const quickOrderInputSchema = z.strictObject({
  items: z
    .array(
      z.strictObject({
        product: z.string().trim().min(1).max(80).describe("SKU code (preferred) or product name"),
        qty: z.number().int().positive().max(1_000_000),
      })
    )
    .min(1)
    .max(20),
  payment_method: z.enum(PAYMENT_METHODS).describe("cash | qris | transfer | tempo (pay later). Ask the user if unknown."),
  pay_now: z
    .boolean()
    .optional()
    .describe("true = already paid (walk-in cash/QRIS/transfer): order is created paid + completed. Not for tempo."),
  customer: z
    .string()
    .trim()
    .max(80)
    .optional()
    .describe("Customer name/company/email. OMIT for a walk-in sale — customers are NOT required."),
  notes: z.string().trim().max(300).optional(),
})

export type QuickOrderInput = z.infer<typeof quickOrderInputSchema>

export type QuickOrderResolution =
  | {
      ok: true
      create: CreateOrderInput
      quote: Quote
      customer_label: string | null
    }
  | { ok: false; message: string; quote?: Quote }

const WALK_IN_WORDS = /^(umum|walk[- ]?in|walkin|tanpa nama|-)$/i

/** Resolves names → ids and prices from the DB. Used for the approval gate, the card and the write. */
export async function resolveQuickOrder(supabase: Supabase, raw: QuickOrderInput): Promise<QuickOrderResolution> {
  const input = quickOrderInputSchema.safeParse(raw)
  if (!input.success) return { ok: false, message: input.error.issues[0]?.message ?? "Invalid order." }
  const v = input.data

  // Customer (optional)
  let customerId: string | null = null
  let customerLabel: string | null = null
  const cq = v.customer?.trim()
  if (cq && !WALK_IN_WORDS.test(cq)) {
    let q = supabase.from("customers").select("id, name, company, email")
    if (z.uuid().safeParse(cq).success) q = q.eq("id", cq)
    else for (const f of tokenSearchFilters(cq, ["name", "company", "email"])) q = q.or(f)
    const { data: customers, error } = await q.limit(5)
    if (error) return { ok: false, message: "Could not look up customers." }
    if (!customers.length)
      return { ok: false, message: `No customer matches "${cq}". Ask the user: use a different name, or leave the customer blank for a walk-in sale.` }
    const exact = customers.filter((c) => [c.name, c.company, c.email].some((x) => x?.toLowerCase() === cq.toLowerCase()))
    if (customers.length > 1 && exact.length !== 1)
      return {
        ok: false,
        message: `Customer "${cq}" is ambiguous: ${customers.map((c) => c.company ?? c.name).join("; ")}. Ask the user which one.`,
      }
    const c = exact[0] ?? customers[0]
    customerId = c.id
    customerLabel = c.company ?? c.name
  }

  // Products
  const lines: { product_id: string; qty: number }[] = []
  for (const it of v.items) {
    let q = supabase.from("products").select("id, sku_code, name")
    if (z.uuid().safeParse(it.product).success) q = q.eq("id", it.product)
    else for (const f of tokenSearchFilters(it.product, ["sku_code", "name"])) q = q.or(f)
    const { data: matches, error } = await q.limit(5)
    if (error) return { ok: false, message: "Could not look up products." }
    const bySku = matches.find((m) => m.sku_code.toLowerCase() === it.product.toLowerCase())
    const pick = bySku ?? (matches.length === 1 ? matches[0] : undefined)
    if (!pick)
      return {
        ok: false,
        message: matches.length
          ? `Product "${it.product}" is ambiguous: ${matches.map((m) => `${m.sku_code} ${m.name}`).join("; ")}. Ask the user which one.`
          : `No product matches "${it.product}".`,
      }
    lines.push({ product_id: pick.id, qty: it.qty })
  }

  const parsed = createOrderSchema.safeParse({
    customer_id: customerId,
    items: lines,
    payment_method: v.payment_method,
    pay_now: v.pay_now ?? false,
    notes: v.notes,
  })
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid order." }

  const quote = await quoteOrder(supabase, { customer_id: customerId, items: lines })
  if (!quote.ok) return { ok: false, message: quote.problems.join(" "), quote }

  return {
    ok: true,
    create: { ...parsed.data, customer_id: customerId },
    quote,
    customer_label: customerLabel,
  }
}
