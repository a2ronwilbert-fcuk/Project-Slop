"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { useChat } from "@ai-sdk/react"
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithApprovalResponses } from "ai"
import { ArrowUp, Check, CircleSlash, Loader2, RotateCcw, Sparkles, Square, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import type { ErpUIMessage } from "@/lib/agent/types"
import { formatIDR } from "@/lib/format"
import { AGENT_OPEN_EVENT } from "./agent-events"
import { Markdown } from "./markdown"
import { StockApprovalCard, CancelOrderCard } from "./approval-cards"
import { InvoiceCommittedCard, InvoiceConfirmCard } from "./invoice-confirm-card"

const SUGGESTIONS = [
  "Which products are below minimum stock?",
  "Who are my top 3 customers by spend?",
  "Restock 20 packs of BRG-ROB-002",
  "Invoice Kedai Kopi Senja for 3 Kopi Arabika Gayo and 10 paper cups",
]

/** Tools whose success changes data shown on the current page. */
const MUTATING_TOOLS = new Set(["tool-restock_product", "tool-adjust_stock", "tool-confirm_invoice", "tool-cancel_order"])

export function AgentDrawer() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState("")
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const refreshed = useRef(new Set<string>())

  const { messages, sendMessage, addToolApprovalResponse, status, stop, error, clearError, setMessages } =
    useChat<ErpUIMessage>({
      transport: new DefaultChatTransport({ api: "/api/chat" }),
      sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
    })

  const busy = status === "submitted" || status === "streaming"

  // ⌘K / Ctrl+K toggles; other components can open it via the event bus.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    function onOpen(e: Event) {
      const prompt = (e as CustomEvent<string | undefined>).detail
      setOpen(true)
      if (prompt) setInput(prompt)
    }
    window.addEventListener("keydown", onKey)
    window.addEventListener(AGENT_OPEN_EVENT, onOpen)
    return () => {
      window.removeEventListener("keydown", onKey)
      window.removeEventListener(AGENT_OPEN_EVENT, onOpen)
    }
  }, [])

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 50)
  }, [open])

  // Keep the newest message in view.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" })
  }, [messages, status])

  // Re-render server data (tables, stats) after the agent changes something.
  useEffect(() => {
    for (const m of messages)
      for (const p of m.parts)
        if (MUTATING_TOOLS.has(p.type) && "state" in p && p.state === "output-available" && "toolCallId" in p) {
          if (!refreshed.current.has(p.toolCallId)) {
            refreshed.current.add(p.toolCallId)
            router.refresh()
          }
        }
  }, [messages, router])

  function submit(text: string) {
    const t = text.trim()
    if (!t || busy) return
    if (error) clearError()
    sendMessage({ text: t })
    setInput("")
  }

  return (
    <Sheet open={open} onOpenChange={setOpen} modal={false}>
      <SheetContent
        side="right"
        showCloseButton={false}
        onInteractOutside={(e) => e.preventDefault()}
        className="w-full gap-0 border-l p-0 shadow-none sm:max-w-[440px]"
      >
        <header className="flex h-12 shrink-0 items-center gap-2 border-b px-4">
          <Sparkles className="size-4" />
          <SheetTitle className="text-sm font-medium">Agent</SheetTitle>
          <SheetDescription className="sr-only">Ask about inventory, customers and orders, or create invoices.</SheetDescription>
          <span className="font-mono text-[10px] text-muted-foreground">Claude</span>
          <div className="ml-auto flex items-center gap-1">
            {messages.length > 0 && (
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="New conversation"
                onClick={() => {
                  stop()
                  setMessages([])
                  clearError()
                }}
              >
                <RotateCcw />
              </Button>
            )}
            <Button variant="ghost" size="icon-xs" aria-label="Close" onClick={() => setOpen(false)}>
              <X />
            </Button>
          </div>
        </header>

        <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4">
          {messages.length === 0 ? (
            <div className="flex h-full flex-col justify-end gap-4">
              <div>
                <p className="text-sm font-medium">What do you need?</p>
                <p className="text-xs text-muted-foreground">
                  Look up stock, customers and orders, restock items, or draft an invoice for approval.
                </p>
              </div>
              <div className="flex flex-col gap-1.5">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => submit(s)}
                    className="rounded-md border px-3 py-2 text-left text-[13px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {messages.map((m) => (
                <MessageView key={m.id} message={m} onApproval={addToolApprovalResponse} />
              ))}
              {status === "submitted" && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="size-3 animate-spin" /> Thinking…
                </div>
              )}
              {error && (
                <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                  {parseError(error)}
                  {parseError(error).startsWith("Your session") && (
                    <>
                      {" "}
                      <a href="/login" className="font-medium underline underline-offset-2">
                        Sign in again
                      </a>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            submit(input)
          }}
          className="shrink-0 border-t p-3"
        >
          <div className="flex items-end gap-2 rounded-lg border bg-background px-3 py-2 focus-within:border-foreground/30">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault()
                  submit(input)
                }
              }}
              rows={1}
              placeholder="Ask or instruct…"
              className="max-h-32 min-h-6 flex-1 resize-none bg-transparent text-[13px] outline-none field-sizing-content placeholder:text-muted-foreground"
            />
            {busy ? (
              <Button type="button" size="icon-xs" variant="outline" aria-label="Stop" onClick={() => stop()}>
                <Square className="size-2.5 fill-current" />
              </Button>
            ) : (
              <Button type="submit" size="icon-xs" aria-label="Send" disabled={!input.trim()}>
                <ArrowUp />
              </Button>
            )}
          </div>
          <p className="mt-1.5 px-1 text-[10px] text-muted-foreground">
            <kbd className="font-mono">⌘K</kbd> toggle · <kbd className="font-mono">⏎</kbd> send · <kbd className="font-mono">⇧⏎</kbd> newline
          </p>
        </form>
      </SheetContent>
    </Sheet>
  )
}

function parseError(error: Error) {
  try {
    const parsed = JSON.parse(error.message)
    if (parsed?.error === "Unauthorized")
      return "Your session has expired or you were signed out (signing out in another tab ends all sessions)."
    if (parsed?.error) return String(parsed.error)
  } catch {}
  return error.message || "Something went wrong."
}

type Part = ErpUIMessage["parts"][number]
type ApprovalFn = (r: { id: string; approved: boolean; reason?: string }) => void | PromiseLike<void>

function MessageView({ message, onApproval }: { message: ErpUIMessage; onApproval: ApprovalFn }) {
  if (message.role === "user") {
    const text = message.parts.map((p) => (p.type === "text" ? p.text : "")).join("")
    return (
      <div className="ml-8 self-end rounded-lg bg-muted px-3 py-2 text-[13px] whitespace-pre-wrap">{text}</div>
    )
  }
  return (
    <div className="flex flex-col gap-2">
      {message.parts.map((part, i) => (
        <PartView key={i} part={part} onApproval={onApproval} />
      ))}
    </div>
  )
}

const TOOL_LABEL: Record<string, { running: string; failed: string }> = {
  "tool-check_inventory": { running: "Checking inventory…", failed: "Inventory lookup failed" },
  "tool-get_customer_spending": { running: "Looking up customers…", failed: "Customer lookup failed" },
  "tool-get_orders": { running: "Fetching orders…", failed: "Order lookup failed" },
  "tool-restock_product": { running: "Restocking…", failed: "Restock failed" },
  "tool-adjust_stock": { running: "Adjusting stock…", failed: "Adjustment failed" },
  "tool-cancel_order": { running: "Cancelling order…", failed: "Cancellation failed" },
  "tool-prepare_invoice": { running: "Preparing invoice draft…", failed: "Draft failed" },
}

function PartView({ part, onApproval }: { part: Part; onApproval: ApprovalFn }) {
  switch (part.type) {
    case "text":
      return part.text ? <Markdown text={part.text} /> : null

    case "tool-confirm_invoice":
      switch (part.state) {
        case "input-streaming":
          return <ToolLine running label="Preparing confirmation" />
        case "input-available":
          return <ToolLine running label="Waiting for approval" />
        case "approval-requested":
          return (
            <InvoiceConfirmCard
              input={part.input}
              onApprove={() => onApproval({ id: part.approval.id, approved: true })}
              onDeny={() => onApproval({ id: part.approval.id, approved: false, reason: "User cancelled" })}
            />
          )
        case "approval-responded":
          return part.approval.approved ? (
            <ToolLine running label="Committing order & invoice" />
          ) : (
            <ToolLine icon="denied" label="Invoice cancelled" />
          )
        case "output-available":
          return <InvoiceCommittedCard result={part.output} />
        case "output-denied":
          return <ToolLine icon="denied" label="Invoice cancelled — nothing was written" />
        case "output-error":
          return <ToolLine icon="error" label="Commit failed" detail={part.errorText} />
      }
      return null

    case "tool-restock_product": {
      const input = part.state === "approval-requested" ? part.input : undefined
      return (
        <WriteTool
          part={part}
          onApproval={onApproval}
          verb={{ running: "Restocking…", denied: "Restock cancelled — nothing was written", failed: "Restock failed" }}
          card={(approve, deny) => (
            input && <StockApprovalCard input={{ kind: "restock", ...input }} onApprove={approve} onDeny={deny} />
          )}
          done={
            part.state === "output-available" ? (
              <ToolLine
                label={`Restocked ${part.output.sku_code}`}
                detail={`+${part.output.added} → ${part.output.stock_qty} ${part.output.unit}`}
              />
            ) : null
          }
        />
      )

    }

    case "tool-adjust_stock": {
      const input = part.state === "approval-requested" ? part.input : undefined
      return (
        <WriteTool
          part={part}
          onApproval={onApproval}
          verb={{ running: "Adjusting stock…", denied: "Adjustment cancelled — nothing was written", failed: "Adjustment failed" }}
          card={(approve, deny) => (
            input && <StockApprovalCard input={{ kind: "adjust", ...input }} onApprove={approve} onDeny={deny} />
          )}
          done={
            part.state === "output-available" ? (
              "unchanged" in part.output ? (
                <ToolLine label={`${part.output.sku_code} already at ${part.output.stock_qty}`} detail="No adjustment needed" />
              ) : (
                <ToolLine
                  label={`Adjusted ${part.output.sku_code}`}
                  detail={`${part.output.stock_before} → ${part.output.stock_qty} ${part.output.unit} (${part.output.change > 0 ? "+" : ""}${part.output.change}) · ${part.output.reason}`}
                />
              )
            ) : null
          }
        />
      )

    }

    case "tool-cancel_order": {
      const input = part.state === "approval-requested" ? part.input : undefined
      return (
        <WriteTool
          part={part}
          onApproval={onApproval}
          verb={{ running: "Cancelling order…", denied: "Cancellation declined — order unchanged", failed: "Cancellation failed" }}
          card={(approve, deny) => (
            input && <CancelOrderCard orderNumber={input.order_number} onApprove={approve} onDeny={deny} />
          )}
          done={
            part.state === "output-available" ? (
              <ToolLine
                label={`Cancelled ${part.output.order_number}`}
                detail={`was ${part.output.previous_status} · stock returned, invoice voided`}
              />
            ) : null
          }
        />
      )
    }

    case "tool-prepare_invoice":
      if (part.state === "output-available") {
        const o = part.output
        return o.ready ? (
          <ToolLine label="Prepared invoice draft" detail={`${o.lines?.length ?? 0} lines · ${formatIDR(o.total)}`} />
        ) : (
          <ToolLine icon="error" label="Draft needs attention" detail={o.error ?? o.problems?.join(" ")} />
        )
      }
      break

    case "tool-check_inventory":
      if (part.state === "output-available")
        return <ToolLine label="Checked inventory" detail={`${part.output.products.length} products`} />
      break

    case "tool-get_customer_spending":
      if (part.state === "output-available")
        return <ToolLine label="Looked up customers" detail={`${part.output.customers.length} results`} />
      break

    case "tool-get_orders":
      if (part.state === "output-available")
        return <ToolLine label="Fetched orders" detail={`${part.output.orders.length} results`} />
      break

    default:
      return null
  }

  // Shared states for the read/write tools above.
  if (part.state === "output-error")
    return <ToolLine icon="error" label={TOOL_LABEL[part.type].failed} detail={part.errorText} />
  if (part.state === "input-streaming" || part.state === "input-available")
    return <ToolLine running label={TOOL_LABEL[part.type].running} />
  return null
}

type WritePart = { state: string; approval?: { id: string }; errorText?: string }

/** Approval lifecycle shared by the stock / cancel write tools (confirm_invoice has its own cards). */
function WriteTool({
  part,
  onApproval,
  verb,
  card,
  done,
}: {
  part: WritePart
  onApproval: ApprovalFn
  verb: { running: string; denied: string; failed: string }
  card: (approve: () => void, deny: () => void) => React.ReactNode
  done: React.ReactNode
}) {
  switch (part.state) {
    case "input-streaming":
    case "input-available":
      return <ToolLine running label={verb.running} />
    case "approval-requested": {
      const id = part.approval!.id
      return card(
        () => onApproval({ id, approved: true }),
        () => onApproval({ id, approved: false, reason: "User cancelled" }),
      )
    }
    case "approval-responded":
      return <ToolLine running label={verb.running} />
    case "output-available":
      return done
    case "output-denied":
      return <ToolLine icon="denied" label={verb.denied} />
    case "output-error":
      return <ToolLine icon="error" label={verb.failed} detail={part.errorText} />
  }
  return null
}

function ToolLine({
  label,
  detail,
  running,
  icon,
}: {
  label: string
  detail?: string
  running?: boolean
  icon?: "error" | "denied"
}) {
  return (
    <div
      className={cn(
        "flex items-start gap-2 text-xs text-muted-foreground",
        icon === "error" && "text-destructive"
      )}
    >
      <span className="mt-0.5 grid size-3.5 shrink-0 place-items-center">
        {running ? (
          <Loader2 className="size-3 animate-spin" />
        ) : icon === "error" || icon === "denied" ? (
          <CircleSlash className="size-3" />
        ) : (
          <Check className="size-3" />
        )}
      </span>
      <span>
        <span className="text-foreground/80">{label}</span>
        {detail && <span className="ml-1.5 font-mono text-[11px] tabular-nums">{detail}</span>}
      </span>
    </div>
  )
}
