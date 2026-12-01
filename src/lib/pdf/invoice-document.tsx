import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer"
import { formatIDR, WALK_IN_LABEL } from "@/lib/format"

/**
 * Swiss / International Typographic Style invoice:
 * 12-column grid, Helvetica only, flush-left ragged-right, hairline rules,
 * strict typographic hierarchy, no colour, no boxes.
 */

export type InvoicePdfData = {
  invoiceNumber: string
  orderNumber: string
  issuedAt: string
  dueAt: string
  status: string
  seller: { name: string; lines: string[] }
  customer: { name: string; company: string | null; email: string | null; phone: string | null; address: string | null } | null
  items: { sku_code: string; product_name: string; qty: number; unit_price: number; line_total: number }[]
  subtotal: number
  tax: number
  taxRate: number
  total: number
  notes: string | null
}

const COL = 515.28 / 12 // A4 width (595.28) minus 40pt margins, 12 columns
const col = (n: number) => ({ width: COL * n })

const s = StyleSheet.create({
  page: {
    paddingTop: 40,
    paddingBottom: 32,
    paddingHorizontal: 40,
    fontFamily: "Helvetica",
    fontSize: 8.5,
    lineHeight: 1.35,
    color: "#111",
  },
  row: { flexDirection: "row" },
  label: { fontSize: 6.5, letterSpacing: 0.6, textTransform: "uppercase", color: "#777", marginBottom: 3 },
  rule: { borderTopWidth: 0.5, borderTopColor: "#111" },
  hair: { borderTopWidth: 0.25, borderTopColor: "#bbb" },
  title: { fontFamily: "Helvetica-Bold", fontSize: 44, letterSpacing: -1.5, lineHeight: 1 },
  bold: { fontFamily: "Helvetica-Bold" },
  mono: { fontFamily: "Courier", fontSize: 8 },
  right: { textAlign: "right" },
  muted: { color: "#777" },
})

export function InvoiceDocument({ data }: { data: InvoicePdfData }) {
  return (
    <Document title={data.invoiceNumber} author={data.seller.name} subject={`Invoice ${data.invoiceNumber}`}>
      <Page size="A4" style={s.page}>
        {/* Masthead: seller (cols 1–6) / document id (cols 7–12) */}
        <View style={s.row}>
          <View style={col(6)}>
            <Text style={s.bold}>{data.seller.name}</Text>
            {data.seller.lines.map((l) => (
              <Text key={l} style={s.muted}>
                {l}
              </Text>
            ))}
          </View>
          <View style={[col(6), { alignItems: "flex-end" }]}>
            <Text style={s.label}>Invoice no.</Text>
            <Text style={[s.bold, { fontSize: 11 }]}>{data.invoiceNumber}</Text>
          </View>
        </View>

        <Text style={[s.title, { marginTop: 72, marginBottom: 20 }]}>Invoice</Text>

        {/* Meta band */}
        <View style={[s.rule, s.row, { paddingTop: 8, marginBottom: 40 }]}>
          <View style={col(6)}>
            <Text style={s.label}>Billed to</Text>
            <Text style={s.bold}>{data.customer ? (data.customer.company ?? data.customer.name) : WALK_IN_LABEL}</Text>
            {data.customer?.company && <Text>{data.customer.name}</Text>}
            {data.customer?.address && <Text style={s.muted}>{data.customer.address}</Text>}
            {data.customer?.email && <Text style={s.muted}>{data.customer.email}</Text>}
            {data.customer?.phone && <Text style={s.muted}>{data.customer.phone}</Text>}
          </View>
          <View style={col(2)}>
            <Text style={s.label}>Issued</Text>
            <Text>{data.issuedAt}</Text>
          </View>
          <View style={col(2)}>
            <Text style={s.label}>Due</Text>
            <Text>{data.dueAt}</Text>
          </View>
          <View style={[col(2), { alignItems: "flex-end" }]}>
            <Text style={s.label}>Order</Text>
            <Text>{data.orderNumber}</Text>
          </View>
        </View>

        {/* Line items */}
        <View style={[s.row, s.rule, { paddingTop: 6, paddingBottom: 6 }]}>
          <Text style={[s.label, col(2), { marginBottom: 0 }]}>SKU</Text>
          <Text style={[s.label, col(5), { marginBottom: 0 }]}>Description</Text>
          <Text style={[s.label, col(1), s.right, { marginBottom: 0 }]}>Qty</Text>
          <Text style={[s.label, col(2), s.right, { marginBottom: 0 }]}>Unit price</Text>
          <Text style={[s.label, col(2), s.right, { marginBottom: 0 }]}>Amount</Text>
        </View>
        {data.items.map((it, i) => (
          <View key={i} style={[s.row, s.hair, { paddingVertical: 6 }]} wrap={false}>
            <Text style={[s.mono, col(2)]}>{it.sku_code}</Text>
            <Text style={col(5)}>{it.product_name}</Text>
            <Text style={[col(1), s.right]}>{it.qty}</Text>
            <Text style={[col(2), s.right]}>{formatIDR(it.unit_price)}</Text>
            <Text style={[col(2), s.right]}>{formatIDR(it.line_total)}</Text>
          </View>
        ))}

        {/* Totals: aligned to cols 9–12 */}
        <View style={[s.row, s.rule, { marginTop: 0 }]} wrap={false}>
          <View style={col(8)} />
          <View style={col(4)}>
            <TotalRow label="Subtotal" value={formatIDR(data.subtotal)} />
            <TotalRow label={`PPN ${Math.round(data.taxRate * 100)}%`} value={formatIDR(data.tax)} />
            <View style={[s.row, s.rule, { paddingTop: 8, marginTop: 4, justifyContent: "space-between" }]}>
              <Text style={s.bold}>Total due</Text>
              <Text style={[s.bold, { fontSize: 14 }]}>{formatIDR(data.total)}</Text>
            </View>
          </View>
        </View>

        {data.notes && (
          <View style={[s.row, { marginTop: 32 }]}>
            <View style={col(6)}>
              <Text style={s.label}>Notes</Text>
              <Text>{data.notes}</Text>
            </View>
          </View>
        )}

        {/* Footer */}
        <View
          style={{
            marginTop: "auto",
            flexDirection: "row",
            justifyContent: "space-between",
            borderTopWidth: 0.25,
            borderTopColor: "#bbb",
            paddingTop: 6,
          }}
        >
          <Text style={s.muted}>Payment within 14 days. Please quote {data.invoiceNumber}.</Text>
        </View>
      </Page>
    </Document>
  )
}

function TotalRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 }}>
      <Text style={{ color: "#777" }}>{label}</Text>
      <Text>{value}</Text>
    </View>
  )
}
