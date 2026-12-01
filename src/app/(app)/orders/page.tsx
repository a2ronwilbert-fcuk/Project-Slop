import { Suspense } from "react"
import type { Metadata } from "next"
import { PageHeader, Stat, TableSkeleton } from "@/components/app/page-header"
import { getOrders } from "@/lib/data"
import { formatIDR, formatNumber } from "@/lib/format"
import { OrdersView, NewOrderButton } from "./orders-view"

export const metadata: Metadata = { title: "Orders" }

export default function OrdersPage({ searchParams }: PageProps<"/orders">) {
  return (
    <>
      <PageHeader title="Orders" description="Sales orders, fulfilment status and invoices.">
        <NewOrderButton />
      </PageHeader>
      <Suspense fallback={<TableSkeleton />}>
        <OrdersData searchParams={searchParams} />
      </Suspense>
    </>
  )
}

async function OrdersData({ searchParams }: { searchParams: PageProps<"/orders">["searchParams"] }) {
  const [sp, orders] = await Promise.all([searchParams, getOrders()])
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
      <OrdersView orders={orders} initialQuery={q} />
    </>
  )
}
