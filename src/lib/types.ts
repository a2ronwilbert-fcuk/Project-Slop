export type Product = {
  id: string
  sku_code: string
  name: string
  category: string
  buy_price: number
  sell_price: number
  stock_qty: number
  min_stock: number
  unit: string
  created_at: string
  updated_at: string
}

export type CustomerStats = {
  id: string
  name: string
  email: string | null
  phone: string | null
  company: string | null
  address: string | null
  created_at: string
  order_count: number
  total_spend: number
  last_order_at: string | null
}

export const PAYMENT_METHODS = ["cash", "qris", "transfer", "tempo"] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]
export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cash: "Cash",
  qris: "QRIS",
  transfer: "Transfer",
  tempo: "Tempo (bayar nanti)",
}

export const ORDER_STATUSES = ["pending", "paid", "shipped", "completed", "cancelled"] as const
export type OrderStatus = (typeof ORDER_STATUSES)[number]

/** Mirrors public.update_order_status(): the DB is the source of truth, this only drives the menu.
 * Cancelling (from any non-final status) requires a reason and is recorded in order_events. */
export const ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ["paid", "cancelled"],
  paid: ["shipped", "cancelled"],
  shipped: ["completed", "cancelled"],
  completed: ["cancelled"],
  cancelled: [],
}

export type OrderItem = {
  id: string
  product_id: string
  sku_code: string
  product_name: string
  qty: number
  unit_price: number
  line_total: number
}

export type Invoice = {
  id: string
  invoice_number: string
  amount: number
  status: "unpaid" | "paid" | "void"
  issued_at: string
  due_at: string
  pdf_path: string | null
}

export type OrderRow = {
  id: string
  order_number: string
  status: OrderStatus
  subtotal: number
  tax: number
  total: number
  notes: string | null
  created_at: string
  payment_method: PaymentMethod | null
  customer: { id: string; name: string; company: string | null } | null
  invoice: Invoice | null
  item_count: number
}

export type StockLog = {
  id: string
  product_id: string
  change_qty: number
  qty_before: number
  qty_after: number
  reason: "sale" | "restock" | "adjustment" | "initial"
  reference: string | null
  note: string | null
  created_at: string
  product: { sku_code: string; name: string } | null
}

export type OrderEvent = {
  id: string
  order_id: string | null
  order_number: string
  event: "cancelled" | "deleted"
  from_status: string | null
  reason: string
  actor_email: string | null
  created_at: string
}
