import { Suspense } from "react"
import type { Metadata } from "next"
import { PageHeader, Stat, TableSkeleton } from "@/components/app/page-header"
import { getCustomers } from "@/lib/data"
import { formatIDR, formatNumber } from "@/lib/format"
import { CustomersView } from "./customers-view"
import { CustomerDialogTrigger } from "./customer-dialog"

export const metadata: Metadata = { title: "Customers" }

export default function CustomersPage({ searchParams }: PageProps<"/customers">) {
  return (
    <>
      <PageHeader title="Customers" description="Lifetime spend and order history per account.">
        <CustomerDialogTrigger />
      </PageHeader>
      <Suspense fallback={<TableSkeleton />}>
        <CustomersData searchParams={searchParams} />
      </Suspense>
    </>
  )
}

async function CustomersData({ searchParams }: { searchParams: PageProps<"/customers">["searchParams"] }) {
  const sp = await searchParams
  const q = typeof sp.q === "string" ? sp.q : ""
  const customers = await getCustomers(q)

  const revenue = customers.reduce((s, c) => s + Number(c.total_spend), 0)
  const orders = customers.reduce((s, c) => s + c.order_count, 0)
  const top = customers[0]

  return (
    <>
      <div className="grid grid-cols-2 divide-x border-b lg:grid-cols-4">
        <Stat label={q ? "Matching customers" : "Customers"} value={formatNumber(customers.length)} />
        <Stat label="Lifetime revenue" value={formatIDR(revenue)} hint="excl. cancelled orders" />
        <Stat label="Orders" value={formatNumber(orders)} hint={orders ? `${formatIDR(revenue / orders)} avg.` : undefined} />
        <Stat label="Top account" value={top?.order_count ? top.company ?? top.name : "—"} hint={top?.order_count ? formatIDR(top.total_spend) : undefined} />
      </div>
      <CustomersView customers={customers} />
    </>
  )
}
