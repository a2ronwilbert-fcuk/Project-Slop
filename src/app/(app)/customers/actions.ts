"use server"

import { refresh } from "next/cache"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { getOrders } from "@/lib/data"

const customerSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  email: z.union([z.email("Invalid email"), z.literal("")]).optional(),
  phone: z.string().trim().max(40).optional(),
  company: z.string().trim().max(120).optional(),
  address: z.string().trim().max(300).optional(),
})

export async function createCustomer(input: z.input<typeof customerSchema>) {
  const parsed = customerSchema.safeParse(input)
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Invalid input" }
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return { ok: false as const, error: "Not authenticated" }

  const blankToNull = (v?: string) => (v && v.trim() ? v.trim() : null)
  const { error } = await supabase.from("customers").insert({
    name: parsed.data.name,
    email: blankToNull(parsed.data.email),
    phone: blankToNull(parsed.data.phone),
    company: blankToNull(parsed.data.company),
    address: blankToNull(parsed.data.address),
  })
  if (error) {
    return {
      ok: false as const,
      error: error.message.includes("customers_email_key") ? "A customer with this email already exists." : error.message,
    }
  }
  refresh()
  return { ok: true as const }
}

export async function fetchCustomerOrders(customerId: string) {
  if (!z.uuid().safeParse(customerId).success) return []
  return getOrders({ customerId, limit: 100 })
}
