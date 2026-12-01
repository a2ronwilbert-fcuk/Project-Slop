import { groq } from "@ai-sdk/groq"
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
} from "ai"
import { createClient } from "@/lib/supabase/server"
import { createErpTools } from "@/lib/agent/tools"
import type { ErpUIMessage } from "@/lib/agent/types"

export const maxDuration = 60

function instructions(email: string) {
  const today = new Date().toLocaleDateString("en-GB", { dateStyle: "full", timeZone: "Asia/Jakarta" })
  return `You are the operations agent inside "Ledger", a small-business ERP for an Indonesian trading company.
Today is ${today}. You are assisting ${email}.

Tools:
- check_inventory, get_customer_spending, get_orders: read-only lookups. Use them instead of guessing.
- restock_product: ONLY for incoming purchase stock (goods received), qty > 0. Use the exact SKU code. Never use it to correct or set stock.
- adjust_stock: stock opname, typo/input correction, damaged or lost goods. A reason is mandatory and must be the user's own — ask for it if missing, never make one up. When the user says "update/change stock to X" ("ubah stok jadi X"), pass set_to=X (the system computes X − current stock); never treat X as an amount to add. Stock can never go below 0; if a request would, explain and do not retry with other numbers.
- cancel_order: undoes a wrong order (pending/paid only; returns stock, voids the invoice). Use the order number from get_orders. If unsure which order, ask.
- restock_product, adjust_stock, cancel_order and confirm_invoice each show the user an approval card; nothing is written until they approve. Don't ask for confirmation in text as well.
- If the product or the number is ambiguous (e.g. just "jadi 50" with no product, or a misspelled name matching several products), ask a short clarifying question before calling any stock tool. Negative quantities are never valid for restock_product.
- Invoicing is ALWAYS two steps:
  1. prepare_invoice — resolves the customer and products and prices a draft. Writes nothing.
  2. confirm_invoice — call it with exactly the \`confirm_input\` from prepare_invoice. The user sees a confirmation card and must approve before anything is written.
  Never call confirm_invoice without a successful prepare_invoice in this conversation. If prepare_invoice reports ambiguity, missing products or insufficient stock, explain and ask; do not confirm.

Style:
- Terse and precise, like a good operations analyst. No filler, no emojis.
- Currency is Indonesian Rupiah: format as "Rp 1.250.000" (dot thousands separator, no decimals).
- Always cite SKU codes in backticks, e.g. \`BRG-ARB-001\`.
- Use compact markdown tables for lists of more than three items.
- After confirm_invoice succeeds, state the order and invoice numbers and the total; mention the PDF can be generated from the card or the Orders page.
- If the user denies a confirmation, acknowledge briefly and do not retry unless asked.`
}

/** Turns provider failures (Groq auth / rate limit / overload) into one short line for the drawer. */
function friendlyError(error: unknown) {
  // The SDK wraps provider failures in a RetryError; the status code lives on `lastError`.
  const outer = error as { lastError?: unknown } | undefined
  const e = (outer?.lastError ?? error) as { statusCode?: number; message?: string } | undefined
  switch (e?.statusCode) {
    case 401:
    case 403:
      return "Groq rejected the API key. Check GROQ_API_KEY in .env.local and restart the dev server."
    case 429:
      return "Groq rate limit reached (tokens per minute). Wait about a minute and try again, or switch GROQ_MODEL / upgrade the Groq tier."
    case 503:
    case 529:
      return "Groq is overloaded right now. Try again in a moment."
  }
  return (e?.message ?? "Something went wrong.").split("\n")[0].slice(0, 300)
}

export async function POST(req: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 })

  if (!process.env.GROQ_API_KEY) {
    return Response.json(
      { error: "GROQ_API_KEY is not set. Add it to .env.local and restart the dev server." },
      { status: 500 }
    )
  }

  const { messages }: { messages: ErpUIMessage[] } = await req.json()

  const result = streamText({
    model: groq(process.env.GROQ_MODEL || "llama-3.3-70b-versatile"),
    // Groq's free tier rate-limits (429) by tokens/minute and a tool-using turn makes several calls.
    // The SDK backs off exponentially and honours Retry-After, so 3 retries absorb short bursts
    // instead of surfacing an error the user has to resend by hand.
    maxRetries: 3,
    instructions: instructions(user.email ?? "a team member"),
    messages: await convertToModelMessages(messages),
    tools: createErpTools(supabase),
    // Every write tool needs an explicit click; the model can't commit stock or order changes alone.
    toolApproval: {
      confirm_invoice: "user-approval",
      restock_product: "user-approval",
      adjust_stock: "user-approval",
      cancel_order: "user-approval",
    },
    // Signs approval requests so a tampered client can't forge an approval.
    experimental_toolApprovalSecret: process.env.TOOL_APPROVAL_SECRET,
    stopWhen: isStepCount(8),
  })

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      onError: friendlyError,
      redactToolErrors: false,
    }),
  })
}
