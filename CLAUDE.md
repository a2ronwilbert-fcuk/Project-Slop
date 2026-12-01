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

## Token / Workflow Rules
- Never scan the whole repo when the target files are known. Open the specific files directly.
- Log every completed fix in `docs/BACKLOG.md` (move the item to **Done** with date + file refs).
- Automated audit: `/auto-pilot` (see `.claude/commands/auto-pilot.md`), which uses the
  `qa-scout` and `sec-auditor` subagents in `.claude/agents/`.

## Audit Log
<!-- /auto-pilot appends a short dated summary of each run here. -->
