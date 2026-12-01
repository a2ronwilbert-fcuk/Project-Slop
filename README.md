# Ledger — Mini ERP with an AI operator

Monochrome Next.js 16 (App Router, Cache Components) ERP on Supabase, with a Claude-powered agent drawer.

## Run it

```bash
# 1. Add your Anthropic key to .env.local (Supabase URL/key are already set)
ANTHROPIC_API_KEY=sk-ant-...

# 2. Start
npm run dev
```

Open http://localhost:3000, click **Create one** to sign up, then press **⌘K / Ctrl+K** for the agent.

> If email confirmation is enabled in Supabase (Auth → Providers → Email), confirm the email before signing in,
> or turn confirmation off for local testing.

Optional env: `ANTHROPIC_MODEL` (default `claude-sonnet-5-5`), `COMPANY_NAME`, `COMPANY_ADDRESS` (`|`-separated lines, printed on invoices).

## Database (Supabase)

| Object | Notes |
| --- | --- |
| `products`, `customers`, `orders`, `order_items`, `invoices`, `stock_logs` | RLS on; `authenticated` has full CRUD, `anon` has nothing |
| `customer_stats` view | `security_invoker` — total spend / order count per customer (excl. cancelled) |
| `commit_order_and_invoice(p_customer_id, p_items jsonb, p_tax_rate, p_notes)` | One transaction: merges duplicate lines, locks product rows `FOR UPDATE` in id order, checks stock, deducts `stock_qty`, writes `stock_logs`, creates order + items + invoice |
| `restock_product(p_product_id, p_qty, p_note)` | Locked increment + `stock_logs` entry |
| Storage bucket `invoices` | Private; PDFs at `YYYY/INV-….pdf`, served via 10-minute signed URLs |

Stock is never edited directly in the UI. It changes only through restock or a sale, so the audit log stays complete.

## Layout

```
src/proxy.ts                       Session refresh + route protection (Next 16 "proxy" = middleware)
src/lib/supabase/                  server/browser clients (@supabase/ssr)
src/lib/data.ts                    Server data access + quoteOrder() (shared pricing)
src/lib/agent/tools.ts             AI tools (run as the signed-in user → RLS applies)
src/lib/pdf/invoice-document.tsx   Swiss-grid invoice (@react-pdf/renderer)
src/components/data-table/         Reusable TanStack Table v9 kit (tablecn-style)
src/components/agent/              ⌘K drawer, approval card, tiny markdown renderer
src/app/(app)/{inventory,customers,orders}
src/app/api/chat/route.ts          streamText + tools + tool approval
```

### Data table kit

`useDataTable({ data, columns })` wires one shared feature set: sorting, global search, multi-select faceted
column filters (`filterFn: "oneOf"`) and pagination. `DataTableToolbar` supports `search={{ mode: "client" }}`
or `{ mode: "server" }`. Server mode writes `?q=` and the Server Component re-queries with `ILIKE` (used on
Customers). Column `meta: { numeric: true }` right-aligns and applies `tabular-nums`, and `meta: { mono: true }`
renders SKU and document codes in Geist Mono.

### Agent invoice flow

1. `prepare_invoice` resolves the customer and products and prices a draft from the DB. It writes nothing.
2. `confirm_invoice` has `toolApproval: "user-approval"`. The drawer shows a confirmation card whose numbers are
   re-fetched from the DB (`previewInvoice`), not taken from the model. Only **Confirm** runs
   `commit_order_and_invoice`. Approvals are HMAC-signed (`TOOL_APPROVAL_SECRET`), so a modified client can't
   forge one.
