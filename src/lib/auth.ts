import { createContext, useContext } from "react"
import { supabase } from "@/lib/supabase"

export type AuthInfo = {
  email: string
  /** Only owners may delete records. The database enforces this too. */
  isOwner: boolean
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthInfo>({ email: "", isOwner: false, signOut: async () => {} })

export const useAuth = () => useContext(AuthContext)

export type AccessResult = "owner" | "staff" | "denied" | "error"

/**
 * Is this signed-in person on the access list (public.app_users)?
 * The database enforces this by itself. The check here is only so the app can
 * explain the problem instead of showing empty pages.
 */
export async function checkAccess(userId: string): Promise<AccessResult> {
  const { data, error } = await supabase
    .from("app_users")
    .select("is_owner")
    .eq("user_id", userId)
    .maybeSingle()

  if (error) {
    // The access list has not been created yet, so the lock is not on either.
    if (error.code === "PGRST205" || error.code === "42P01") return "owner"
    console.error("Access check failed:", error)
    return "error"
  }
  if (!data) return "denied"
  return data.is_owner ? "owner" : "staff"
}
