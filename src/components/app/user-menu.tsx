import { LogOut } from "lucide-react"
import { getUser } from "@/lib/supabase/server"
import { signOut } from "@/app/auth-actions"

export async function UserMenu() {
  const user = await getUser()
  const email = user?.email ?? ""

  return (
    <div className="flex items-center gap-2 rounded-md px-2 py-1.5">
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted font-mono text-[11px] uppercase">
        {email.slice(0, 1)}
      </span>
      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{email}</span>
      <form action={signOut}>
        <button
          type="submit"
          aria-label="Sign out"
          className="grid size-6 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <LogOut className="size-3.5" />
        </button>
      </form>
    </div>
  )
}
