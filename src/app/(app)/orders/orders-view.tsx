"use client"

import { createContext, useContext, useEffect, useState, useTransition } from "react"
import { Check, FileDown, Loader2, Sparkles, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { DataTable, DataTableColumnHeader } from "@/components/data-table/data-table"
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar"
import { columnHelper } from "@/components/data-table/features"
import { useDataTable } from "@/components/data-table/use-data-table"
import { openAgent } from "@/components/agent/agent-events"
import { formatDate, formatIDR, WALK_IN_LABEL } from "@/lib/format"
import { ORDER_STATUSES, ORDER_TRANSITIONS, PAYMENT_LABELS, type OrderRow, type OrderStatus } from "@/lib/types"
import { deleteOrderPermanently, generateInvoicePdf, updateOrderStatus } from "./actions"
import { ReasonDialog } from "./reason-dialog"
import { OrderStatusBadge } from "./status-badge"

/** Whether the signed-in user is the owner (atasan) — gates the permanent-delete action. */
const OwnerContext = createContext(false)

function StatusMenu({ order }: { order: OrderRow }) {
  const isOwner = useContext(OwnerContext)
  const [pending, startTransition] = useTransition()
  const [dialog, setDialog] = useState<"cancel" | "delete" | null>(null)

  function set(status: OrderStatus) {
    if (status === order.status) return
    if (status === "cancelled") return setDialog("cancel")
    startTransition(async () => {
      const res = await updateOrderStatus(order.id, status)
      if (!res.ok) toast.error(res.error)
      else toast.success(`${order.order_number} → ${status}`)
    })
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            className="inline-flex items-center gap-1 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            disabled={pending}
            onClick={(e) => e.stopPropagation()}
          >
            <OrderStatusBadge status={order.status} />
            {pending && <Loader2 className="size-3 animate-spin text-muted-foreground" />}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-44">
          <DropdownMenuLabel className="text-xs text-muted-foreground">Set status</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {ORDER_STATUSES.map((s) => (
            <DropdownMenuItem
              key={s}
              onSelect={() => set(s)}
              disabled={s !== order.status && !ORDER_TRANSITIONS[order.status].includes(s)}
              className="capitalize"
            >
              <OrderStatusBadge status={s} className="border-0 px-0" />
              {s === order.status && <Check className="ml-auto" />}
            </DropdownMenuItem>
          ))}
          {isOwner && order.status === "cancelled" && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => setDialog("delete")}>
                <Trash2 />
                Hapus permanen…
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <ReasonDialog
        open={dialog === "cancel"}
        onOpenChange={(o) => !o && setDialog(null)}
        title={`Batalkan ${order.order_number}?`}
        description={
          order.status === "completed" || order.status === "shipped"
            ? "Stok dikembalikan dan invoice di-void. Uang cash/QRIS dikembalikan manual. Alasan tercatat dan bisa dilihat atasan."
            : "Stok dikembalikan dan invoice di-void. Alasan tercatat dan bisa dilihat atasan."
        }
        confirmLabel="Batalkan order"
        onConfirm={async (reason) => {
          const res = await updateOrderStatus(order.id, "cancelled", reason)
          if (res.ok) toast.success(`${order.order_number} dibatalkan`)
          return res
        }}
      />
      <ReasonDialog
        open={dialog === "delete"}
        onOpenChange={(o) => !o && setDialog(null)}
        title={`Hapus permanen ${order.order_number}?`}
        description="Order, item dan invoice dihapus dan tidak bisa dikembalikan. Salinan lengkapnya tetap disimpan di log atasan."
        confirmLabel="Hapus permanen"
        onConfirm={async (reason) => {
          const res = await deleteOrderPermanently(order.id, reason)
          if (res.ok) toast.success(`${order.order_number} dihapus permanen`)
          return res
        }}
      />
    </>
  )
}

export function InvoicePdfButton({ orderId, hasPdf }: { orderId: string; hasPdf?: boolean }) {
  const [pending, startTransition] = useTransition()

  function onClick(e: React.MouseEvent) {
    e.stopPropagation()
    // Open the tab synchronously so pop-up blockers allow it, then point it at the signed URL.
    const tab = window.open("about:blank", "_blank")
    startTransition(async () => {
      const res = await generateInvoicePdf(orderId)
      if (!res.ok) {
        tab?.close()
        toast.error(res.error)
        return
      }
      if (tab) tab.location.href = res.url
      else window.location.href = res.url
      toast.success("Invoice PDF saved to storage")
    })
  }

  return (
    <Button variant="outline" size="xs" onClick={onClick} disabled={pending}>
      {pending ? <Loader2 className="animate-spin" /> : <FileDown />}
      {hasPdf ? "PDF" : "Generate"}
    </Button>
  )
}

const h = columnHelper<OrderRow>()

const columns = h.columns([
  h.accessor("order_number", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Order" />,
    meta: { mono: true },
    sortFn: "alphanumeric",
  }),
  h.accessor("created_at", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Date" />,
    cell: ({ getValue }) => <span className="text-muted-foreground tabular-nums">{formatDate(getValue(), true)}</span>,
    sortFn: "datetime",
    enableGlobalFilter: false,
  }),
  h.accessor((o) => o.customer?.company ?? o.customer?.name ?? WALK_IN_LABEL, {
    id: "customer",
    header: ({ column }) => <DataTableColumnHeader column={column} title="Customer" />,
    cell: ({ row }) => (
      <div className="min-w-0">
        <div className="truncate font-medium">{row.original.customer?.company ?? row.original.customer?.name ?? WALK_IN_LABEL}</div>
        {row.original.customer?.company && (
          <div className="truncate text-xs text-muted-foreground">{row.original.customer.name}</div>
        )}
      </div>
    ),
    filterFn: "oneOf",
    sortFn: "text",
  }),
  h.accessor((o) => (o.payment_method ? PAYMENT_LABELS[o.payment_method] : "—"), {
    id: "payment",
    header: "Payment",
    cell: ({ getValue }) => <span className="text-muted-foreground">{getValue()}</span>,
    enableSorting: false,
  }),
  h.accessor("item_count", {
    header: "Items",
    cell: ({ getValue }) => <span className="text-muted-foreground">{getValue()}</span>,
    meta: { numeric: true },
  }),
  h.accessor("status", {
    header: "Status",
    cell: ({ row }) => <StatusMenu order={row.original} />,
    filterFn: "oneOf",
    enableSorting: false,
  }),
  h.accessor((o) => Number(o.total), {
    id: "total",
    header: ({ column }) => <DataTableColumnHeader column={column} title="Total" />,
    cell: ({ getValue }) => <span className="font-medium">{formatIDR(getValue())}</span>,
    meta: { numeric: true },
    sortFn: "basic",
  }),
  h.accessor((o) => o.invoice?.invoice_number ?? "", {
    id: "invoice",
    header: "Invoice",
    cell: ({ row }) =>
      row.original.invoice ? (
        <div className="flex items-center justify-end gap-2">
          <span className="font-mono text-[12.5px] text-muted-foreground tabular-nums">
            {row.original.invoice.invoice_number}
          </span>
          <InvoicePdfButton orderId={row.original.id} hasPdf={Boolean(row.original.invoice.pdf_path)} />
        </div>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
    meta: { numeric: true },
  }),
])

export function OrdersView({
  orders,
  initialQuery,
  isOwner = false,
}: {
  orders: OrderRow[]
  initialQuery?: string
  isOwner?: boolean
}) {
  const table = useDataTable({
    data: orders,
    columns,
    initialSorting: [{ id: "created_at", desc: true }],
    getRowId: (o) => o.id,
  })

  // Deep links like /orders?q=SO-261201-ABCDE pre-fill the client search.
  useEffect(() => {
    if (initialQuery) table.setGlobalFilter(initialQuery)
  }, [initialQuery, table])

  return (
    <OwnerContext.Provider value={isOwner}>
    <div className="space-y-4 p-6">
      <DataTableToolbar
        table={table}
        search={{ mode: "client", placeholder: "Search order, invoice, customer…" }}
        filters={[
          {
            columnId: "status",
            title: "Status",
            options: ORDER_STATUSES.map((s) => ({ label: s[0].toUpperCase() + s.slice(1), value: s })),
          },
          { columnId: "customer", title: "Customer" },
        ]}
      />
      <DataTable
        table={table}
        emptyMessage={
          <div className="space-y-2">
            <p>No orders yet.</p>
            <Button variant="outline" size="sm" onClick={() => openAgent("Create an order and invoice for ")}>
              <Sparkles />
              Create one with the agent
            </Button>
          </div>
        }
      />
    </div>
    </OwnerContext.Provider>
  )
}
