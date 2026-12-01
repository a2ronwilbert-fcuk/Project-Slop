# Backlog

Priority order: **P0** (security / RLS / corrupt stock writes) → **P1** (broken features) → **P2** (minor polish).
Format: `- [ ] <ID> <title> — <evidence> — source: qa|sec`

> Audit 2026-12-02: QA chat test plan was **blocked by login** (no test credentials), so only the
> login page was exercised. Re-run `/auto-pilot` after signing in to the Playwright browser.

## P0
_(none open)_

## P1
_(none open)_

## P2
- [ ] P2-1 (advisors also list the 4 intentional app RPCs as `authenticated_security_definer_function_executable` — expected, ignore) `public.rls_auto_enable()` (SECURITY DEFINER) has EXECUTE granted to anon/authenticated. It's an `event_trigger` function, so it can't actually be called via `/rpc`, but revoke anyway for hygiene — advisors `anon_/authenticated_security_definer_function_executable` — source: sec
- [ ] P2-2 No startup guard for `TOOL_APPROVAL_SECRET` (set locally, 64 chars; make sure it's also set on Vercel) — `src/app/api/chat/route.ts:81` — source: sec
- [ ] P2-3 AI tool schemas aren't `.strict()`; `query`/`customer`/`sku_code` strings have no `.max()`; invoice `qty` and `items` have no upper bound — `src/lib/agent/tools.ts:20-23,42-45,62-66,87-91,121-132,194-198` — source: sec
- [ ] P2-4 Raw Postgres error messages reach the chat UI — `src/app/api/chat/route.ts:89` (`redactToolErrors: false`), `src/lib/agent/tools.ts:33,55,79,98,106,206`, `src/app/(app)/inventory/actions.ts:82`, `src/app/(app)/customers/actions.ts:34` — source: sec
- [ ] P2-5 Chat request body isn't validated or size-capped, and there's no rate limit on the paid Groq endpoint — `src/app/api/chat/route.ts:69` — source: sec
- [ ] P2-6 Leaked-password protection is off and the minimum password length is 6 — advisor `auth_leaked_password_protection`; `src/app/auth-actions.ts:9` — source: sec
- [ ] P2-7 `buy_price`/`sell_price` have no max, no finite check and no rounding to currency scale — `src/app/(app)/inventory/actions.ts:20-21` — source: sec
- [ ] P2-8 Empty login submit shows no visible validation (unconfirmed; the browser's native "required" tooltip may have shown but doesn't appear in snapshots) — `/login` — source: qa

## Done
- [x] P1-1 Added `adjust_stock` — migration `p1_1_adjust_stock_rpc` (SECURITY DEFINER, row lock, mandatory reason, rejects result < 0 and zero/huge deltas, logs `adjustment`); AI tool `adjust_stock` with strict Zod (`set_to` XOR `change`, `set_to` → delta = X − current) at `src/lib/agent/tools.ts:118`; `restock_product` description/schema narrowed (strict, SKU max 32); system prompt rules at `src/app/api/chat/route.ts:22-24`; drawer label/result at `src/components/agent/agent-drawer.tsx`. Verified in a rolled-back tx: negative result, blank reason, zero delta rejected; valid -1 wrote 1 log row — 2026-12-02. **Not yet verified end-to-end through the chat UI** (QA needs a login).
- [x] P1-2 Order status is now atomic and guarded — migration `p1_2_update_order_status_rpc`: lifecycle pending→paid→shipped→completed, cancel only from pending/paid, cancel returns stock (+ `stock_logs` rows) and voids the invoice, completed/cancelled are final; direct UPDATE on `orders` (except `notes`) and `invoices` (except `pdf_path`) revoked. App: `src/app/(app)/orders/actions.tsx:19-32`, menu disables invalid targets (`src/lib/types.ts` `ORDER_TRANSITIONS`, `orders-view.tsx`). Verified in a rolled-back tx: cancel restored stock 6→8, invoice=void, 1 log row, skip/terminal transitions rejected, direct status writes denied — 2026-12-02. **Behaviour change:** orders can no longer be moved to arbitrary statuses.
- [x] P0-1 Public sign-up closed in code: removed `signUp`/`authenticate` and the "Create one" toggle — `src/app/auth-actions.ts:32`, `src/app/login/login-form.tsx` — 2026-12-02. **Manual step still required:** turn off "Allow new users to sign up" in Supabase Dashboard → Authentication → Sign In / Providers (the API stays open until then). Remaining risk: RLS is still blanket `authenticated` (fine for a single trusted team; revisit with a staff allowlist if you add untrusted users).
- [x] P0-2 Stock writes locked to audited RPCs — migration `p0_2_lock_stock_writes_to_rpcs`: `restock_product` + `commit_order_and_invoice` now SECURITY DEFINER (EXECUTE: authenticated only), `UPDATE(stock_qty)` revoked, `stock_logs` read-only for users, opening-balance log moved to trigger `products_log_initial_stock`; app insert removed at `src/app/(app)/inventory/actions.ts:47-50`. Verified: direct stock_qty update and stock_logs delete denied as `authenticated`; name update still allowed — 2026-12-02
- [x] (verified, no fix needed) Stock can't go negative: `products_stock_qty_check CHECK (stock_qty >= 0)`, and both `restock_product` and `commit_order_and_invoice` lock product rows `FOR UPDATE` — 2026-12-02
- [x] (verified, no fix needed) `SUPABASE_SERVICE_ROLE_KEY` isn't used anywhere in `src/`; `customer_stats` view has `security_invoker=true` — 2026-12-02
