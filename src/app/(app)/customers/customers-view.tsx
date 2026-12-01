"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Loader2, Mail, MapPin, Phone, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { DataTable, DataTableColumnHeader } from "@/components/data-table/data-table"
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar"
import { columnHelper } from "@/components/data-table/features"
import { useDataTable } from "@/components/data-table/use-data-table"
import { openAgent } from "@/components/agent/agent-events"
import { OrderStatusBadge } from "@/app/(app)/orders/status-badge"
import { formatDate, formatIDR, formatNumber } from "@/lib/format"
import type { CustomerStats, OrderRow } from "@/lib/types"
import { fetchCustomerOrders } from "./actions"

const h = columnHelper<CustomerStats>()

const columns = h.columns([
  h.accessor("name", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Customer" />,
    cell: ({ row }) => (
      <div className="min-w-0">
        <div className="truncate font-medium">{row.original.name}</div>
        <div className="truncate text-xs text-muted-foreground">{row.original.company ?? "—"}</div>
      </div>
    ),
    sortFn: "text",
  }),
  h.accessor((c) => c.email ?? "", {
    id: "email",
    header: "Email",
    cell: ({ getValue }) => <span className="text-muted-foreground">{getValue() || "—"}</span>,
  }),
  h.accessor((c) => c.phone ?? "", {
    id: "phone",
    header: "Phone",
    cell: ({ getValue }) => <span className="text-muted-foreground tabular-nums">{getValue() || "—"}</span>,
  }),
  h.accessor("order_count", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Orders" />,
    cell: ({ getValue }) => formatNumber(getValue()),
    meta: { numeric: true },
    sortFn: "basic",
  }),
  h.accessor((c) => Number(c.total_spend), {
    id: "total_spend",
    header: ({ column }) => <DataTableColumnHeader column={column} title="Total spend" />,
    cell: ({ getValue }) => <span className="font-medium">{formatIDR(getValue())}</span>,
    meta: { numeric: true },
    sortFn: "basic",
  }),
  h.accessor((c) => c.last_order_at ?? "", {
    id: "last_order_at",
    header: ({ column }) => <DataTableColumnHeader column={column} title="Last order" />,
    cell: ({ getValue }) => <span className="text-muted-foreground">{formatDate(getValue() || null)}</span>,
    meta: { numeric: true },
    sortFn: "text",
    sortUndefined: "last",
  }),
])

export function CustomersView({ customers }: { customers: CustomerStats[] }) {
  const [selected, setSelected] = useState<CustomerStats | null>(null)
  const table = useDataTable({
    data: customers,
    columns,
    initialSorting: [{ id: "total_spend", desc: true }],
    getRowId: (c) => c.id,
  })

  return (
    <div className="space-y-4 p-6">
      {/* Server-side search (ILIKE on name / email / company via ?q=) */}
      <DataTableToolbar table={table} search={{ mode: "server", placeholder: "Search name, email, company…" }} />
      <DataTable table={table} onRowClick={setSelected} emptyMessage="No customers found." />
      <CustomerSheet customer={selected} onClose={() => setSelected(null)} />
    </div>
  )
}

function CustomerSheet({ customer, onClose }: { customer: CustomerStats | null; onClose: () => void }) {
  // Keyed by customer id so switching customers shows a spinner without resetting state in the effect.
  const [loaded, setLoaded] = useState<{ id: string; orders: OrderRow[] } | null>(null)
  const orders = customer && loaded?.id === customer.id ? loaded.orders : null

  useEffect(() => {
    if (!customer) return
    let cancelled = false
    fetchCustomerOrders(customer.id).then((o) => !cancelled && setLoaded({ id: customer.id, orders: o }))
    return () => {
      cancelled = true
    }
  }, [customer])

  const avg = customer && customer.order_count ? Number(customer.total_spend) / customer.order_count : 0

  return (
    <Sheet open={Boolean(customer)} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full gap-0 sm:max-w-lg">
        {customer && (
          <>
            <SheetHeader className="border-b">
              <SheetTitle>{customer.name}</SheetTitle>
              <SheetDescription>{customer.company ?? "Individual"}</SheetDescription>
              <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                {customer.email && (
                  <div className="flex items-center gap-2">
                    <Mail className="size-3" /> {customer.email}
                  </div>
                )}
                {customer.phone && (
                  <div className="flex items-center gap-2 tabular-nums">
                    <Phone className="size-3" /> {customer.phone}
                  </div>
                )}
                {customer.address && (
                  <div className="flex items-center gap-2">
                    <MapPin className="size-3" /> {customer.address}
                  </div>
                )}
              </div>
            </SheetHeader>

            <div className="grid grid-cols-3 divide-x border-b">
              <Metric label="Total spend" value={formatIDR(customer.total_spend)} />
              <Metric label="Orders" value={formatNumber(customer.order_count)} />
              <Metric label="Avg. order" value={formatIDR(avg)} />
            </div>

            <div className="flex items-center justify-between px-4 pt-4 pb-2">
              <h3 className="text-sm font-medium">Order history</h3>
              <Button
                variant="outline"
                size="xs"
                onClick={() => {
                  onClose()
                  openAgent(`Create an invoice for ${customer.name}${customer.company ? ` (${customer.company})` : ""}: `)
                }}
              >
                <Sparkles />
                New invoice
              </Button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 pb-4">
              {orders === null ? (
                <div className="flex h-24 items-center justify-center text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" />
                </div>
              ) : orders.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">No orders yet.</p>
              ) : (
                <ul className="divide-y rounded-md border">
                  {orders.map((o) => (
                    <li key={o.id}>
                      <Link
                        href={`/orders?q=${encodeURIComponent(o.order_number)}`}
                        className="flex items-center gap-3 px-3 py-2.5 text-sm hover:bg-muted/50"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-mono text-[12.5px] tabular-nums">{o.order_number}</div>
                          <div className="text-xs text-muted-foreground tabular-nums">
                            {formatDate(o.created_at)} · {o.item_count} item{o.item_count === 1 ? "" : "s"}
                          </div>
                        </div>
                        <OrderStatusBadge status={o.status} />
                        <span className="w-28 text-right tabular-nums">{formatIDR(o.total)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <Separator />
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-4 py-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-sm font-semibold tabular-nums">{value}</div>
    </div>
  )
}
