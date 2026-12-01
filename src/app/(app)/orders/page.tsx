import { Suspense } from "react"
import type { Metadata } from "next"
import { PageHeader, Stat, TableSkeleton } from "@/components/app/page-header"
import { getCustomers, getIsOwner, getOrderEvents, getOrders, getProducts } from "@/lib/data"
import { formatIDR, formatNumber } from "@/lib/format"
import { OrdersView } from "./orders-view"
import { NewOrderButton } from "./new-order-dialog"
import { OrderEventsButton } from "./order-events"

export const metadata: Metadata = { title: "Orders" }

export default function OrdersPage({ searchParams }: PageProps<"/orders">) {
  return (
    <>
      <PageHeader title="Orders" description="Sales orders, fulfilment status and invoices.">
        <Suspense fallback={null}>
          <NewOrderActions />
        </Suspense>
      </PageHeader>
      <Suspense fallback={<TableSkeleton />}>
        <OrdersData searchParams={searchParams} />
      </Suspense>
    </>
  )
}

async function NewOrderActions() {
  const [products, customers, isOwner] = await Promise.all([getProducts(), getCustomers(), getIsOwner()])
  const events = isOwner ? await getOrderEvents() : []
  return (
    <>
    {isOwner && <OrderEventsButton events={events} />}
    <NewOrderButton
      products={products.map(({ id, sku_code, name, unit, sell_price, stock_qty }) => ({
        id,
        sku_code,
        name,
        unit,
        sell_price: Number(sell_price),
        stock_qty,
      }))}
      customers={customers.map(({ id, name, company }) => ({ id, name, company }))}
    />
    </>
  )
}

async function OrdersData({ searchParams }: { searchParams: PageProps<"/orders">["searchParams"] }) {
  const [sp, orders, isOwner] = await Promise.all([searchParams, getOrders(), getIsOwner()])
  const q = typeof sp.q === "string" ? sp.q : ""

  const active = orders.filter((o) => o.status !== "cancelled")
  const revenue = active.reduce((s, o) => s + Number(o.total), 0)
  const outstanding = orders
    .filter((o) => o.invoice?.status === "unpaid")
    .reduce((s, o) => s + Number(o.total), 0)
  const toShip = orders.filter((o) => o.status === "paid").length

  return (
    <>
      <div className="grid grid-cols-2 divide-x border-b lg:grid-cols-4">
        <Stat label="Orders" value={formatNumber(orders.length)} hint={`${formatNumber(active.length)} active`} />
        <Stat label="Revenue" value={formatIDR(revenue)} hint="incl. PPN" />
        <Stat label="Outstanding" value={formatIDR(outstanding)} hint="unpaid invoices" />
        <Stat label="Ready to ship" value={formatNumber(toShip)} hint="paid, not shipped" />
      </div>
      <OrdersView orders={orders} initialQuery={q} isOwner={isOwner} />
    </>
  )
}
