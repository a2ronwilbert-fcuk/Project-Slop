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
  (`restock_product`, `adjust_stock`, `create_order`, `update_order_status`): lock rows
  `FOR UPDATE`, reject `< 0`, write `stock_logs`. EXECUTE is granted to `authenticated` only
  (never `anon`) — the linter's `authenticated_security_definer_function_executable` warnings for
  these are expected.
- **Order lifecycle** lives in `update_order_status()` (pending→paid→shipped→completed; cancel from
  any non-cancelled status returns stock + voids invoice, REQUIRES a reason and writes `order_events`). `ORDER_TRANSITIONS` in `src/lib/types.ts` mirrors it
  for the UI — change both together. `orders`/`invoices` have no direct UPDATE grant except
  `orders.notes` and `invoices.pdf_path`; no direct INSERT/DELETE on `orders`/`order_items`/`invoices`.
- **Owner role.** `app_roles` (role `owner`, assigned by SQL only) + `is_owner()`. Only owners read
  `order_events` (RLS) and may call `delete_order_permanently()` (cancelled orders only; snapshot kept).
  Never grant roles from the app, and never add a delete path that skips `order_events`.
- **One order path.** Every order (manual "Buat Order" form and the chat's `quick_create_order`) goes
  through `create_order()` via `src/lib/orders.ts` (`createOrderRpc`). Customer is optional (NULL =
  "Customer Umum / Walk-in", `WALK_IN_LABEL`); `payment_method` is cash|qris|transfer|tempo; `pay_now`
  creates the order `completed` + invoice `paid` (never for tempo). Don't add a second insert path.
- **No public sign-up.** RLS policies are blanket `authenticated`, so accounts are admin-created
  only. Don't re-add a sign-up flow without first adding a staff allowlist to RLS.

- **Every restricted write needs a UI path.** When you lock a write down at the DB (revoke/RPC-only),
  add the matching UI/agent action in the same change — a user must always be able to undo a
  human mistake (e.g. `Adjust stock` dialog + `adjust_stock` agent tool, both → `adjust_stock` RPC).
- **Dialog forms with modes/inputs must mount fresh on open** (render the form component only while
  open, keyed by record) — stale state can turn "set to N" into "add N".
- **Auth:** sign out with `scope: "local"`; the supabase-js default `global` kills every session of the account.
- **Chat token budget:** Groq free tier is 8k tokens/min; keep tool outputs small (`check_inventory`
  defaults to 15 rows). A "Groq rate limit" error is quota, not a bug in the app's auth.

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
- **2026-12-02 (run 2)** — QA (haiku, QA test account) verified the chat drawer: "ubah stok … jadi X"
  → `adjust_stock` set-to (not +X), over-reduction rejected cleanly, ambiguous input → clarifying
  question, test stock restored. Found and fixed P1-3 (multi-word search, now word-AND via
  `tokenSearchFilters`). P1-4 (Groq 429s) mitigated with retries, still open pending quota
  check. New P2: agent leaks tool names / mislabels category. Search rule: never use a single
  contiguous `ilike %phrase%` for user-typed names; use `tokenSearchFilters`.
- **2026-12-02 (run 3, user-driven)** — User reported: can't reduce stock in UI, unclear "Min",
  agent runs out of tokens, chat shows "Unauthorized". All four were real gaps my earlier QA missed
  because it tested what I built, not how it's used. Fixed: UI Adjust stock dialog, "Min stock"
  label/helper, signOut scope local + clear 401 message, token-cheaper `check_inventory`. Verified
  order/tax/invoice math and stock↔log reconciliation with SQL (all correct). Lesson: audit
  user flows end-to-end (including "undo a mistake") and use SQL integrity checks, not only
  the happy path of new code.
