import { Suspense } from "react"
import type { Metadata } from "next"
import { PageHeader, Stat, TableSkeleton } from "@/components/app/page-header"
import { getProducts, getStockLogs } from "@/lib/data"
import { formatIDR, formatNumber } from "@/lib/format"
import { InventoryView } from "./inventory-view"
import { ProductDialogTrigger } from "./product-dialog"

export const metadata: Metadata = { title: "Inventory" }

export default function InventoryPage() {
  return (
    <>
      <PageHeader title="Inventory" description="Stock levels, pricing and movement history.">
        <ProductDialogTrigger />
      </PageHeader>
      <Suspense fallback={<TableSkeleton />}>
        <InventoryData />
      </Suspense>
    </>
  )
}

async function InventoryData() {
  const [products, logs] = await Promise.all([getProducts(), getStockLogs()])

  const stockValue = products.reduce((s, p) => s + Number(p.buy_price) * p.stock_qty, 0)
  const retailValue = products.reduce((s, p) => s + Number(p.sell_price) * p.stock_qty, 0)
  const low = products.filter((p) => p.stock_qty <= p.min_stock)
  const units = products.reduce((s, p) => s + p.stock_qty, 0)

  return (
    <>
      <div className="grid grid-cols-2 divide-x border-b lg:grid-cols-4">
        <Stat label="Active SKUs" value={formatNumber(products.length)} hint={`${formatNumber(units)} units on hand`} />
        <Stat label="Stock value (cost)" value={formatIDR(stockValue)} />
        <Stat label="Retail value" value={formatIDR(retailValue)} hint={`${formatIDR(retailValue - stockValue)} margin`} />
        <Stat
          label="Below minimum"
          value={formatNumber(low.length)}
          hint={low.length ? low.map((p) => p.sku_code).slice(0, 3).join(", ") : "All stocked"}
        />
      </div>
      <InventoryView products={products} logs={logs} />
    </>
  )
}
