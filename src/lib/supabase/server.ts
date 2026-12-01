import "server-only"
import { cookies } from "next/headers"
import { connection } from "next/server"
import { createServerClient } from "@supabase/ssr"

/**
 * Supabase client bound to the current request's auth cookies.
 * All queries run as the signed-in user, so RLS ("authenticated" policies) applies.
 */
export async function createClient() {
  // Auth is per-request: opt out of prerendering before anything reads time/cookies.
  await connection()
  const cookieStore = await cookies()

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          } catch {
            // Called from a Server Component — cookies are read-only there.
            // The proxy refreshes the session, so this is safe to ignore.
          }
        },
      },
    }
  )
}

/** Returns the authenticated user, or null. Verifies the JWT with Supabase Auth. */
export async function getUser() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  return data.user
}
