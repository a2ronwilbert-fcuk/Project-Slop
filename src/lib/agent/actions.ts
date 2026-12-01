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
