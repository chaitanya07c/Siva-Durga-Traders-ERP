import { toast } from "sonner"

/**
 * An admin can open a business's records to look at them. The database only lets
 * an admin read; this makes the app say so instead of showing "Saved".
 */
const KEY = "view_business"

export const getViewedBusinessId = () => (typeof window === "undefined" ? null : sessionStorage.getItem(KEY))

export const setViewedBusinessId = (id: string | null) => {
  if (id) sessionStorage.setItem(KEY, id)
  else sessionStorage.removeItem(KEY)
}

let lastRefusedAt = 0

const showSuccess = toast.success
// Some screens say "Saved" without checking. Right after a refused change that would be untrue.
toast.success = ((...args: Parameters<typeof showSuccess>) =>
  Date.now() - lastRefusedAt < 5000 ? "" : showSuccess(...args)) as typeof showSuccess

/** Used by Supabase for every request. Outside of viewing it changes nothing. */
export const viewingFetch: typeof fetch = async (input, init) => {
  const viewed = getViewedBusinessId()
  if (!viewed) return fetch(input, init)
  const url = input instanceof Request ? input.url : String(input)
  if (!url.includes("/rest/v1/")) return fetch(input, init)

  const method = (init?.method ?? "GET").toUpperCase()
  if (method !== "GET" && method !== "HEAD") {
    // The app clears old Recycle Bin entries by itself. Nobody asked for that, so say nothing.
    if (!(method === "DELETE" && url.includes("/recycle_bin?expires_at=lte"))) {
      lastRefusedAt = Date.now()
      const te = localStorage.getItem("app_lang") === "te"
      toast.error(te ? "ఇక్కడ చూడడం మాత్రమే. ఏమీ మారలేదు." : "You can only view here. Nothing was changed.", { id: "view-only" })
    }
    return new Response(JSON.stringify({ code: "view_only", message: "View only" }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    })
  }
  const headers = new Headers(init?.headers)
  headers.set("x-view-business", viewed)
  return fetch(input, { ...init, headers })
}
