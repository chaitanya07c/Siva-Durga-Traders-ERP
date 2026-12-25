import { createContext, useContext } from "react"
import { supabase } from "@/lib/supabase"
import type { Business } from "@/lib/business"

export type AuthInfo = {
  /** Only the business itself may delete records. The database enforces this too. */
  isOwner: boolean
  /** Set while an admin is looking at a business's records. */
  stopViewing: (() => void) | null
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthInfo>({ isOwner: false, stopViewing: null, signOut: async () => {} })

export const useAuth = () => useContext(AuthContext)

export type Access =
  | { kind: "admin" }
  | { kind: "business"; business: Business; isOwner: boolean; mustChangePassword: boolean }
  | { kind: "paused" | "denied" | "error" }

/**
 * What may this signed-in person open? The database enforces this by itself. The
 * check here is only so the app can show the right page and name.
 */
export async function checkAccess(userId: string): Promise<Access> {
  const { data, error } = await supabase
    .from("app_users")
    .select("is_admin, is_owner, must_change_password, businesses(*)")
    .eq("user_id", userId)
    .maybeSingle()

  if (error) {
    console.error("Access check failed:", error)
    return { kind: "error" }
  }
  if (!data) return { kind: "denied" }
  if (data.is_admin) return { kind: "admin" }
  const business = data.businesses as unknown as Business | null
  if (!business) return { kind: "denied" }
  if (business.is_paused) return { kind: "paused" }
  return { kind: "business", business, isOwner: data.is_owner, mustChangePassword: data.must_change_password }
}

export type SignInError = "wrong" | "unconfirmed" | "many" | "paused" | "network"

/** Signs in with a business name. Returns null when it worked. */
export async function signInBusiness(business: string, password: string): Promise<SignInError | null> {
  const { data, error } = await supabase.functions.invoke("business-sign-in", { body: { business, password } })
  if (error) {
    const reason = (await error.context?.json?.().catch(() => null))?.error
    return ["wrong", "many", "paused"].includes(reason) ? reason : "network"
  }
  const { error: sessionError } = await supabase.auth.setSession(data)
  return sessionError ? "network" : null
}
