// Signs a business in with its name and password. Supabase itself only knows
// emails, so each business has a hidden one made from its id.
// Deploy without the JWT check: nobody is signed in yet when this is called.
import { createClient } from "npm:@supabase/supabase-js@2"

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
}
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } })

// Keep the same as in business-admin.
const nameKey = (name: string) => name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "")
const signInEmail = (businessId: string) => `${businessId}@business.example.com`

const options = { auth: { persistSession: false, autoRefreshToken: false } }

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors })
  try {
    const { business, password } = await req.json().catch(() => ({}))
    if (typeof business !== "string" || typeof password !== "string" || !password || business.length > 200 || password.length > 200) {
      return reply(401, { error: "wrong" })
    }
    const key = nameKey(business)
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown"
    const url = Deno.env.get("SUPABASE_URL")!
    const server = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, options)

    const { data: allowed, error: countError } = await server.rpc("begin_sign_in", { p_name_key: key, p_ip: ip })
    if (countError) throw countError
    if (!allowed) return reply(429, { error: "many" })

    const { data: found, error: findError } = await server.from("businesses").select("id, is_paused").eq("name_key", key).maybeSingle()
    if (findError) throw findError
    // The same answer for a wrong name and a wrong password.
    if (!found) return reply(401, { error: "wrong" })

    const visitor = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, options)
    const { data, error } = await visitor.auth.signInWithPassword({ email: signInEmail(found.id), password })
    if (error?.status === 429) return reply(429, { error: "many" })
    if (error?.code === "invalid_credentials") return reply(401, { error: "wrong" })
    if (error) throw error
    if (found.is_paused) {
      await visitor.auth.signOut({ scope: "local" })
      return reply(403, { error: "paused" })
    }
    const { error: noteError } = await server.rpc("sign_in_worked", { p_name_key: key, p_ip: ip })
    if (noteError) console.error("Could not note the sign in:", noteError.message)
    return reply(200, { access_token: data.session!.access_token, refresh_token: data.session!.refresh_token })
  } catch (error) {
    console.error("Sign in failed:", error)
    return reply(500, { error: "server" })
  }
})
