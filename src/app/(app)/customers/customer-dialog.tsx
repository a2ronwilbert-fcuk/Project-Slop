"use client"

import { useState, useTransition } from "react"
import { Loader2, Plus } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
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
import { createCustomer } from "./actions"

export function CustomerDialogTrigger() {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function onSubmit(formData: FormData) {
    setError(null)
    const v = Object.fromEntries(formData) as Record<string, string> & { name: string }
    startTransition(async () => {
      const res = await createCustomer(v)
      if (!res.ok) return setError(res.error)
      toast.success(`Added ${v.name}`)
      setOpen(false)
    })
  }

  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        <Plus />
        Add customer
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New customer</DialogTitle>
            <DialogDescription>Customers can be invoiced from Orders or the agent.</DialogDescription>
          </DialogHeader>
          <form action={onSubmit} className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <Label className="mb-1.5 text-xs text-muted-foreground">Name</Label>
              <Input name="name" required autoFocus />
            </div>
            <div className="col-span-2">
              <Label className="mb-1.5 text-xs text-muted-foreground">Company</Label>
              <Input name="company" />
            </div>
            <div>
              <Label className="mb-1.5 text-xs text-muted-foreground">Email</Label>
              <Input name="email" type="email" />
            </div>
            <div>
              <Label className="mb-1.5 text-xs text-muted-foreground">Phone</Label>
              <Input name="phone" />
            </div>
            <div className="col-span-2">
              <Label className="mb-1.5 text-xs text-muted-foreground">Address</Label>
              <Textarea name="address" rows={2} />
            </div>
            {error && <p className="col-span-2 text-sm text-destructive">{error}</p>}
            <DialogFooter className="col-span-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending && <Loader2 className="animate-spin" />}
                Create customer
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
