"use client"

import { useState } from "react"
import { ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { formatDate } from "@/lib/format"
import type { OrderEvent } from "@/lib/types"

/** Owner-only log of cancellations and permanent deletes (rows come back only for owners via RLS). */
export function OrderEventsButton({ events }: { events: OrderEvent[] }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <ShieldCheck />
        Log batal
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>Log pembatalan &amp; penghapusan</SheetTitle>
            <SheetDescription>Hanya terlihat oleh atasan. Catatan ini tidak bisa diubah atau dihapus.</SheetDescription>
          </SheetHeader>
          {events.length === 0 ? (
            <p className="px-4 text-sm text-muted-foreground">Belum ada pembatalan.</p>
          ) : (
            <ul className="divide-y px-4 pb-6 text-sm">
              {events.map((e) => (
                <li key={e.id} className="space-y-0.5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[12.5px] tabular-nums">{e.order_number}</span>
                    <span
                      className={
                        e.event === "deleted"
                          ? "text-[11px] font-medium tracking-wide text-destructive uppercase"
                          : "text-[11px] tracking-wide text-muted-foreground uppercase"
                      }
                    >
                      {e.event === "deleted" ? "Dihapus permanen" : `Dibatalkan dari ${e.from_status}`}
                    </span>
                  </div>
                  <p>{e.reason}</p>
                  <p className="text-xs text-muted-foreground">
                    {e.actor_email ?? "—"} · {formatDate(e.created_at, true)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </SheetContent>
      </Sheet>
    </>
  )
}
