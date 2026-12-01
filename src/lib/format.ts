const idr = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
})

/** Shown wherever an order/invoice has no customer. */
export const WALK_IN_LABEL = "Customer Umum / Walk-in"

const num = new Intl.NumberFormat("id-ID")

/** Rp 1.250.000 */
export function formatIDR(value: number | string | null | undefined) {
  return idr.format(Number(value ?? 0)).replace(/ /g, " ")
}

export function formatNumber(value: number | string | null | undefined) {
  return num.format(Number(value ?? 0))
}

export function formatDate(value: string | Date | null | undefined, withTime = false) {
  if (!value) return "—"
  const d = typeof value === "string" ? new Date(value) : value
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit", hour12: false } : {}),
    timeZone: "Asia/Jakarta",
  })
}

/** PPN (Indonesian VAT) applied to every invoice. Must match the RPC default. */
export const TAX_RATE = 0.11
