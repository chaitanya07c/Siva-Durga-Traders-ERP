import { supabase } from "@/lib/supabase"
import type { Business } from "@/lib/business"

export type BusinessDetails = Pick<Business, "name" | "owner_name" | "phone" | "address">

type Action =
  | ({ action: "create"; password: string } & BusinessDetails)
  | ({ action: "update"; id: string } & BusinessDetails)
  | { action: "password"; id: string; password: string }
  | { action: "pause" | "restart"; id: string }

export async function listBusinesses(): Promise<Business[]> {
  const { data, error } = await supabase.from("businesses").select("*").order("created_at")
  if (error) throw error
  return data
}

/** Returns null when it worked, otherwise a short reason. */
export async function runAdminAction(body: Action): Promise<string | null> {
  const { error } = await supabase.functions.invoke("business-admin", { body })
  if (!error) return null
  return (await error.context?.json?.().catch(() => null))?.error ?? "network"
}
