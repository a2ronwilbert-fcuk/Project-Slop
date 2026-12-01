"use server"

import { redirect } from "next/navigation"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"

const credentials = z.object({
  email: z.email("Enter a valid email"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  next: z.string().optional(),
})

export type AuthState = { error?: string; message?: string }

function safeNext(next?: string) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/inventory"
}

export async function signIn(_: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = credentials.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { error: parsed.error.issues[0]?.message }

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  })
  if (error) return { error: error.message }
  redirect(safeNext(parsed.data.next))
}

// Public sign-up is intentionally NOT offered: RLS grants every authenticated user full access,
// so accounts must be created by an admin (Supabase Dashboard → Authentication → Users).

export async function signOut() {
  const supabase = await createClient()
  // "local": only this browser signs out. The default ("global") revokes every session of the
  // account, which silently logged other tabs/browsers out and surfaced as "Unauthorized" in chat.
  await supabase.auth.signOut({ scope: "local" })
  redirect("/login")
}
