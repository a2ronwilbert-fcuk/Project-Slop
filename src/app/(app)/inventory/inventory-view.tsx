"use client"

import { useState } from "react"
import { History, MoreHorizontal, PackagePlus, Pencil, SlidersHorizontal } from "lucide-react"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { DataTable, DataTableColumnHeader } from "@/components/data-table/data-table"
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar"
import { columnHelper } from "@/components/data-table/features"
import { useDataTable } from "@/components/data-table/use-data-table"
import { formatDate, formatIDR, formatNumber } from "@/lib/format"
import type { Product, StockLog } from "@/lib/types"
import { AdjustStockDialog, ProductDialog, RestockDialog } from "./product-dialog"

type StockStatus = "In stock" | "Low stock" | "Out of stock"

function stockStatus(p: Product): StockStatus {
  if (p.stock_qty === 0) return "Out of stock"
  if (p.stock_qty <= p.min_stock) return "Low stock"
  return "In stock"
}

export function StockBadge({ product }: { product: Product }) {
  const status = stockStatus(product)
  if (status === "In stock") return <span className="text-xs text-muted-foreground">In stock</span>
  return (
    <Badge
      variant={status === "Out of stock" ? "destructive" : "outline"}
      className="gap-1.5 rounded-sm font-normal"
    >
      <span
        className={cn("size-1.5 rounded-full", status === "Out of stock" ? "bg-destructive" : "bg-foreground")}
      />
      {status}
    </Badge>
  )
}

// ---- Product columns (module scope: stable for TanStack v9) ----
type RowActions = {
  onEdit: (p: Product) => void
  onRestock: (p: Product) => void
  onAdjust: (p: Product) => void
  onHistory: (p: Product) => void
}

const ph = columnHelper<Product>()

function productColumns(actions: RowActions) {
  return ph.columns([
    ph.accessor("sku_code", {
      header: ({ column }) => <DataTableColumnHeader column={column} title="SKU" />,
      meta: { mono: true, label: "SKU" },
      sortFn: "alphanumeric",
    }),
    ph.accessor("name", {
      header: ({ column }) => <DataTableColumnHeader column={column} title="Product" />,
      cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
      sortFn: "text",
    }),
    ph.accessor("category", {
      header: ({ column }) => <DataTableColumnHeader column={column} title="Category" />,
      cell: ({ getValue }) => <span className="text-muted-foreground">{getValue()}</span>,
      filterFn: "oneOf",
    }),
    ph.accessor((p) => stockStatus(p), {
      id: "status",
      header: "Status",
      cell: ({ row }) => <StockBadge product={row.original} />,
      filterFn: "oneOf",
      enableSorting: false,
    }),
    ph.accessor("stock_qty", {
      header: ({ column }) => <DataTableColumnHeader column={column} title="On hand" />,
      cell: ({ row }) => (
        <span className={cn(row.original.stock_qty <= row.original.min_stock && "font-medium")}>
          {formatNumber(row.original.stock_qty)}
          <span className="ml-1 text-muted-foreground">{row.original.unit}</span>
        </span>
      ),
      meta: { numeric: true },
      sortFn: "basic",
    }),
    ph.accessor("min_stock", {
      header: ({ column }) => (
        <span title="Minimum stock (reorder level): a product shows “Low stock” when on hand is at or below this number">
          <DataTableColumnHeader column={column} title="Min stock" />
        </span>
      ),
      cell: ({ getValue }) => <span className="text-muted-foreground">{formatNumber(getValue())}</span>,
      meta: { numeric: true },
      sortFn: "basic",
    }),
    ph.accessor("buy_price", {
      header: ({ column }) => <DataTableColumnHeader column={column} title="Cost" />,
      cell: ({ getValue }) => <span className="text-muted-foreground">{formatIDR(getValue())}</span>,
      meta: { numeric: true },
      sortFn: "basic",
    }),
    ph.accessor("sell_price", {
      header: ({ column }) => <DataTableColumnHeader column={column} title="Price" />,
      cell: ({ getValue }) => formatIDR(getValue()),
      meta: { numeric: true },
      sortFn: "basic",
    }),
    ph.display({
      id: "actions",
      cell: ({ row }) => (
        <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-xs" aria-label="Row actions">
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
              <DropdownMenuItem onSelect={() => actions.onRestock(row.original)}>
                <PackagePlus />
                Restock
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => actions.onAdjust(row.original)}>
                <SlidersHorizontal />
                Adjust stock
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => actions.onEdit(row.original)}>
                <Pencil />
                Edit
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => actions.onHistory(row.original)}>
                <History />
                Stock history
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ),
    }),
  ])
}

// ---- Stock log columns ----
const lh = columnHelper<StockLog>()
const REASON_LABEL: Record<StockLog["reason"], string> = {
  sale: "Sale",
  restock: "Restock",
  adjustment: "Adjustment",
  initial: "Opening",
}

const logColumns = lh.columns([
  lh.accessor("created_at", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Time" />,
    cell: ({ getValue }) => <span className="text-muted-foreground">{formatDate(getValue(), true)}</span>,
    meta: { mono: true },
    sortFn: "datetime",
    enableGlobalFilter: false,
  }),
  lh.accessor((l) => l.product?.sku_code ?? "", {
    id: "sku",
    header: "SKU",
    meta: { mono: true },
  }),
  lh.accessor((l) => l.product?.name ?? "", { id: "product", header: "Product" }),
  lh.accessor((l) => REASON_LABEL[l.reason], {
    id: "reason",
    header: "Type",
    cell: ({ getValue }) => (
      <Badge variant="outline" className="rounded-sm font-normal">
        {getValue()}
      </Badge>
    ),
    filterFn: "oneOf",
  }),
  lh.accessor("change_qty", {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Change" />,
    cell: ({ getValue }) => {
      const v = getValue()
      return <span className={cn(v < 0 ? "text-foreground" : "text-muted-foreground")}>{v > 0 ? `+${v}` : v}</span>
    },
    meta: { numeric: true },
    sortFn: "basic",
  }),
  lh.accessor("qty_before", {
    header: "Before",
    cell: ({ getValue }) => <span className="text-muted-foreground">{getValue()}</span>,
    meta: { numeric: true },
  }),
  lh.accessor("qty_after", { header: "After", meta: { numeric: true } }),
  lh.accessor((l) => l.reference ?? l.note ?? "", {
    id: "reference",
    header: "Reference",
    cell: ({ getValue }) => <span className="text-muted-foreground">{getValue() || "—"}</span>,
    meta: { className: "max-w-56 truncate" },
  }),
])

export function InventoryView({ products, logs }: { products: Product[]; logs: StockLog[] }) {
  const [view, setView] = useState<"stock" | "logs">("stock")
  const [editing, setEditing] = useState<Product | null>(null)
  const [restocking, setRestocking] = useState<Product | null>(null)
  const [adjusting, setAdjusting] = useState<Product | null>(null)

  const logTable = useDataTable({
    data: logs,
    columns: logColumns,
    initialSorting: [{ id: "created_at", desc: true }],
    pageSize: 25,
    getRowId: (l) => l.id,
  })

  // Built once (stable for TanStack v9); handlers only touch stable setters / the table instance.
  const [columns] = useState(() =>
    productColumns({
      onEdit: setEditing,
      onRestock: setRestocking,
      onAdjust: setAdjusting,
      onHistory: (p) => {
        logTable.setGlobalFilter(p.sku_code)
        setView("logs")
      },
    })
  )

  const productTable = useDataTable({
    data: products,
    columns,
    initialSorting: [{ id: "sku_code", desc: false }],
    getRowId: (p) => p.id,
  })

  return (
    <div className="space-y-4 p-6">
      <div className="flex items-center gap-1 border-b">
        {(
          [
            ["stock", "Stock", products.length],
            ["logs", "Audit log", logs.length],
          ] as const
        ).map(([key, label, count]) => (
          <button
            key={key}
            onClick={() => setView(key)}
            className={cn(
              "-mb-px border-b-2 border-transparent px-2 pb-2 text-sm text-muted-foreground hover:text-foreground",
              view === key && "border-foreground text-foreground"
            )}
          >
            {label}
            <span className="ml-1.5 font-mono text-xs tabular-nums text-muted-foreground">{count}</span>
          </button>
        ))}
      </div>

      {view === "stock" ? (
        <>
          <DataTableToolbar
            table={productTable}
            search={{ mode: "client", placeholder: "Search SKU or product…" }}
            filters={[
              { columnId: "category", title: "Category" },
              {
                columnId: "status",
                title: "Status",
                options: ["In stock", "Low stock", "Out of stock"].map((v) => ({ label: v, value: v })),
              },
            ]}
          />
          <DataTable table={productTable} onRowClick={setRestocking} emptyMessage="No products match." />
        </>
      ) : (
        <>
          <DataTableToolbar
            table={logTable}
            search={{ mode: "client", placeholder: "Search SKU, product, reference…" }}
            filters={[{ columnId: "reason", title: "Type" }]}
          />
          <DataTable table={logTable} emptyMessage="No stock movements yet." />
        </>
      )}

      <ProductDialog product={editing} open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)} />
      <RestockDialog
        product={restocking}
        open={Boolean(restocking)}
        onOpenChange={(o) => !o && setRestocking(null)}
      />
      <AdjustStockDialog
        product={adjusting}
        open={Boolean(adjusting)}
        onOpenChange={(o) => !o && setAdjusting(null)}
      />
    </div>
  )
}
