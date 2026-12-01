"use server"

import { refresh } from "next/cache"
import { renderToBuffer } from "@react-pdf/renderer"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { getOrderDetail } from "@/lib/data"
import { formatDate, TAX_RATE } from "@/lib/format"
import { ORDER_STATUSES } from "@/lib/types"
import { createOrderRpc, type CreateOrderInput } from "@/lib/orders"
import { InvoiceDocument, type InvoicePdfData } from "@/lib/pdf/invoice-document"

async function authedClient() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) throw new Error("Not authenticated")
  return supabase
}

/** Manual "Buat Order" form. Same RPC (create_order) as the AI agent. */
export async function createOrder(input: CreateOrderInput) {
  const supabase = await authedClient()
  try {
    const o = await createOrderRpc(supabase, input)
    refresh()
    return { ok: true as const, order: o }
  } catch (e) {
    return { ok: false as const, error: e instanceof Error ? e.message : "Could not create the order." }
  }
}

export async function updateOrderStatus(orderId: string, status: string, reason?: string) {
  const parsed = z
    .strictObject({
      orderId: z.uuid(),
      status: z.enum(ORDER_STATUSES),
      reason: z.string().trim().min(3, "A cancellation reason is required").max(300).optional(),
    })
    .safeParse({ orderId, status, reason })
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Invalid status" }
  if (parsed.data.status === "cancelled" && !parsed.data.reason)
    return { ok: false as const, error: "A cancellation reason is required" }

  const supabase = await authedClient()
  // Atomic in the DB: validates the transition, returns stock on cancel, syncs the invoice.
  const { error } = await supabase.rpc("update_order_status", {
    p_order_id: parsed.data.orderId,
    p_status: parsed.data.status,
    p_reason: parsed.data.reason ?? null,
  })
  if (error) return { ok: false as const, error: error.message }

  refresh()
  return { ok: true as const }
}

/** Owner only (enforced in the DB): permanently deletes a cancelled order, keeping a snapshot in order_events. */
export async function deleteOrderPermanently(orderId: string, reason: string) {
  const parsed = z
    .strictObject({ orderId: z.uuid(), reason: z.string().trim().min(3, "A reason is required").max(300) })
    .safeParse({ orderId, reason })
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Invalid input" }
  const supabase = await authedClient()
  const { data, error } = await supabase.rpc("delete_order_permanently", {
    p_order_id: parsed.data.orderId,
    p_reason: parsed.data.reason,
  })
  if (error) return { ok: false as const, error: error.message }
  refresh()
  return { ok: true as const, order_number: data as string }
}

/**
 * Renders the Swiss-grid invoice PDF, stores it in the private `invoices`
 * bucket and returns a short-lived signed URL.
 */
export async function generateInvoicePdf(orderId: string) {
  if (!z.uuid().safeParse(orderId).success) return { ok: false as const, error: "Invalid order" }
  const supabase = await authedClient()

  const order = await getOrderDetail(supabase, orderId)
  const invoice = Array.isArray(order.invoice) ? order.invoice[0] : order.invoice
  if (!invoice) return { ok: false as const, error: "This order has no invoice." }

  const data: InvoicePdfData = {
    invoiceNumber: invoice.invoice_number,
    orderNumber: order.order_number,
    issuedAt: formatDate(invoice.issued_at),
    dueAt: formatDate(invoice.due_at),
    status: invoice.status,
    seller: {
      name: process.env.COMPANY_NAME ?? "Ledger Trading Co.",
      lines: (process.env.COMPANY_ADDRESS ?? "Jl. Sudirman Kav. 52, Jakarta 12190|NPWP 01.234.567.8-901.000").split("|"),
    },
    customer: order.customer,
    items: order.items.map((i) => ({ ...i, unit_price: Number(i.unit_price), line_total: Number(i.line_total) })),
    subtotal: Number(order.subtotal),
    tax: Number(order.tax),
    taxRate: Number(order.subtotal) > 0 ? Number(order.tax) / Number(order.subtotal) : TAX_RATE,
    total: Number(order.total),
    notes: order.notes,
  }

  const buffer = await renderToBuffer(<InvoiceDocument data={data} />)
  const path = `${new Date(invoice.issued_at).getUTCFullYear()}/${invoice.invoice_number}.pdf`

  const { error: uploadError } = await supabase.storage
    .from("invoices")
    .upload(path, buffer, { contentType: "application/pdf", upsert: true })
  if (uploadError) return { ok: false as const, error: `Upload failed: ${uploadError.message}` }

  await supabase.from("invoices").update({ pdf_path: path }).eq("id", invoice.id)

  const { data: signed, error: signError } = await supabase.storage
    .from("invoices")
    .createSignedUrl(path, 60 * 10, { download: false })
  if (signError) return { ok: false as const, error: signError.message }

  refresh()
  return { ok: true as const, url: signed.signedUrl, path }
}
