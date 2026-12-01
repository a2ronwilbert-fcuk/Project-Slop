@AGENTS.md

# mini-erp-ai — Project Memory

## Stack
- **Framework:** Next.js App Router + TypeScript (see `AGENTS.md`: this Next.js version has breaking changes — read `node_modules/next/dist/docs/` before writing framework code).
- **UI:** Tailwind CSS + shadcn/ui (`components.json`).
- **Data:** Supabase (Postgres + Row Level Security).
- **AI:** Vercel AI SDK with `@ai-sdk/groq`, model `openai/gpt-oss-20b`.
- **Chat route:** `src/app/api/chat/route.ts` (AI tools for stock lookup/mutation live here).

## Stock Rules (non-negotiable)
- **`restock_product`** — incoming purchase stock ONLY. Input `qty` must be `> 0`. Never used for corrections.
- **`adjust_stock`** — stock opname, typo/input correction, damaged/lost goods.
  - Requires a non-empty `reason`.
  - Must reject any operation that would leave `stock < 0`.
- **"Update/change stock to X"** (e.g. "ubah stok jadi 50") means an absolute target:
  compute `delta = X - current_stock` and call `adjust_stock` with that delta and a reason.
  Never call `restock_product` for this, and never treat X as a delta.
- If the product or target number is ambiguous, ask a clarifying question instead of writing.

## Security Rules
- Every Supabase table must have **RLS enabled** with explicit policies. No table ships without RLS.
- `SUPABASE_SERVICE_ROLE_KEY` must **never** be imported or referenced in client components
  (`"use client"` files) or exposed via a `NEXT_PUBLIC_*` variable. Server-only code only.
- All AI tool inputs must use **strict Zod validation** (`z.object({...}).strict()`, bounded
  numbers, `.int()` where applicable, non-empty strings for reasons/identifiers).

- **Stock writes only via RPC.** `products.stock_qty` has no UPDATE grant for `authenticated`;
  `stock_logs` is read-only for users. Changes go through SECURITY DEFINER RPCs
  (`restock_product`, `adjust_stock`, `commit_order_and_invoice`, `update_order_status`): lock rows
  `FOR UPDATE`, reject `< 0`, write `stock_logs`. EXECUTE is granted to `authenticated` only
  (never `anon`) — the linter's `authenticated_security_definer_function_executable` warnings for
  these are expected.
- **Order lifecycle** lives in `update_order_status()` (pending→paid→shipped→completed; cancel from
  pending/paid returns stock + voids invoice). `ORDER_TRANSITIONS` in `src/lib/types.ts` mirrors it
  for the UI — change both together. `orders`/`invoices` have no direct UPDATE grant except
  `orders.notes` and `invoices.pdf_path`.
- **No public sign-up.** RLS policies are blanket `authenticated`, so accounts are admin-created
  only. Don't re-add a sign-up flow without first adding a staff allowlist to RLS.

## Token / Workflow Rules
- Never scan the whole repo when the target files are known. Open the specific files directly.
- Log every completed fix in `docs/BACKLOG.md` (move the item to **Done** with date + file refs).
- Automated audit: `/auto-pilot` (see `.claude/commands/auto-pilot.md`), which uses the
  `qa-scout` and `sec-auditor` subagents in `.claude/agents/`.

## Audit Log
<!-- /auto-pilot appends a short dated summary of each run here. -->
- **2026-12-02** — First run. QA was blocked at login (no test credentials), so chat scenarios are
  untested. Security audit: 2 P0 fixed (open sign-up in code — dashboard toggle still manual;
  stock_qty/stock_logs directly writable), 2 P1 fixed (added `adjust_stock` tool + RPC; atomic,
  guarded order status with stock return on cancel). 8 P2 left in backlog. Verified OK: no
  service-role key in `src/`, `stock_qty >= 0` CHECK, RPC row locks, `customer_stats` is
  `security_invoker`. DB fixes were verified in rolled-back transactions; build passes.
