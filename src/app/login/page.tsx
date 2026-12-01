import { Suspense } from "react"
import type { Metadata } from "next"
import { LoginForm } from "./login-form"

export const metadata: Metadata = { title: "Sign in" }

export default function LoginPage() {
  return (
    <main className="grid min-h-svh lg:grid-cols-[1fr_1.1fr]">
      <section className="flex flex-col justify-between p-8 sm:p-12">
        <div className="flex items-center gap-2 text-sm font-medium">
          <span className="grid size-6 place-items-center rounded bg-foreground font-mono text-[11px] text-background">
            L
          </span>
          Ledger
        </div>

        <div className="mx-auto w-full max-w-sm">
          <h1 className="text-xl font-semibold tracking-tight">Sign in to Ledger</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Inventory, customers and invoicing for your business.
          </p>
          <Suspense>
            <LoginForm />
          </Suspense>
        </div>

        <p className="text-xs text-muted-foreground">Mini ERP · Supabase · Claude</p>
      </section>

      <aside className="hidden border-l bg-muted/30 lg:flex lg:flex-col lg:justify-center lg:p-16">
        <div className="max-w-md space-y-6">
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Operator</p>
          <blockquote className="text-2xl leading-snug font-medium tracking-tight">
            “Restock 20 packs of Robusta, then invoice Kedai Kopi Senja for 3 Arabika and a grinder.”
          </blockquote>
          <div className="grid grid-cols-3 border-t pt-6 font-mono text-xs tabular-nums">
            <div>
              <div className="text-muted-foreground">SKU</div>
              <div className="mt-1">BRG-ROB-002</div>
            </div>
            <div>
              <div className="text-muted-foreground">Qty</div>
              <div className="mt-1">+20</div>
            </div>
            <div>
              <div className="text-muted-foreground">Total</div>
              <div className="mt-1">Rp 3.758.850</div>
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            Press <kbd className="rounded border bg-background px-1.5 py-0.5 font-mono text-[11px]">⌘K</kbd> anywhere to
            open the agent.
          </p>
        </div>
      </aside>
    </main>
  )
}
