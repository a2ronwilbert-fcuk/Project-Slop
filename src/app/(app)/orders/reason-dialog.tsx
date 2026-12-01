"use client"

import { useState, useTransition } from "react"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

type Result = { ok: true } | { ok: false; error: string }

/** Confirmation that requires a written reason (cancel order, permanent delete). */
export function ReasonDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  confirmLabel: string
  onConfirm: (reason: string) => Promise<Result>
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" onClick={(e) => e.stopPropagation()}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {/* Mounted only while open: the reason never carries over to another order. */}
        {open && <ReasonForm confirmLabel={confirmLabel} onConfirm={onConfirm} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

function ReasonForm({
  confirmLabel,
  onConfirm,
  onClose,
}: {
  confirmLabel: string
  onConfirm: (reason: string) => Promise<Result>
  onClose: () => void
}) {
  const [reason, setReason] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const valid = reason.trim().length >= 3

  return (
    <div className="space-y-3">
      <div>
        <Label className="mb-1.5 text-xs text-muted-foreground">Alasan (wajib, tercatat)</Label>
        <Textarea rows={3} maxLength={300} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} />
        {!valid && reason.length > 0 && <p className="mt-1 text-xs text-muted-foreground">Minimal 3 karakter.</p>}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={pending}>
          Kembali
        </Button>
        <Button
          variant="destructive"
          disabled={!valid || pending}
          onClick={() =>
            startTransition(async () => {
              setError(null)
              const res = await onConfirm(reason.trim())
              if (!res.ok) setError(res.error)
              else onClose()
            })
          }
        >
          {pending && <Loader2 className="animate-spin" />}
          {confirmLabel}
        </Button>
      </DialogFooter>
    </div>
  )
}
