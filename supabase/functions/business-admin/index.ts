// What the admin page does: add or edit a business, give it a new password,
// pause or restart it. Only for people marked is_admin in public.app_users.
import { createClient } from "npm:@supabase/supabase-js@2"

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-view-business",
}
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } })

// Keep the same as in business-sign-in.
const nameKey = (name: string) => name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "")
const signInEmail = (businessId: string) => `${businessId}@business.example.com`

class Refused extends Error {}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "")

// The PDF bills can only print English letters.
const readDetails = (body: Record<string, unknown>) => {
  const details = {
    name: text(body.name, 60),
    owner_name: text(body.owner_name, 60),
    phone: text(body.phone, 30),
    address: text(body.address, 120),
  }
  if (nameKey(details.name).length < 2) throw new Refused("name")
  if (Object.values(details).some((value) => /[^\x20-\x7E]/.test(value))) throw new Refused("english")
  return { ...details, name_key: nameKey(details.name) }
}

const checkPassword = (password: unknown, key: string): string => {
  if (typeof password !== "string" || password.length < 10 || password.length > 72) throw new Refused("short")
  if (nameKey(password).includes(key)) throw new Refused("guess")
  return password
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors })
  try {
    const server = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const token = req.headers.get("Authorization")?.replace(/^Bearer /i, "") ?? ""
    const { data: caller } = await server.auth.getUser(token)
    if (!caller?.user) return reply(401, { error: "denied" })
    const { data: entry, error: entryError } = await server.from("app_users").select("is_admin").eq("user_id", caller.user.id).maybeSingle()
    if (entryError) throw entryError
    if (!entry?.is_admin) return reply(403, { error: "denied" })

    const body = await req.json()

    const addSignIn = async (businessId: string, password: string) => {
      const { data, error } = await server.auth.admin.createUser({ email: signInEmail(businessId), password, email_confirm: true })
      if (error) throw error
      const { error: listError } = await server.from("app_users")
        .insert({ user_id: data.user.id, business_id: businessId, is_owner: true, must_change_password: true })
      if (listError) {
        await server.auth.admin.deleteUser(data.user.id)
        throw listError
      }
    }

    if (body.action === "create") {
      const details = readDetails(body)
      const password = checkPassword(body.password, details.name_key)
      const { data: made, error } = await server.from("businesses").insert(details).select("id").single()
      if (error?.code === "23505") throw new Refused("taken")
      if (error) throw error
      try {
        await addSignIn(made.id, password)
      } catch (failed) {
        await server.from("businesses").delete().eq("id", made.id) // new and still empty
        throw failed
      }
      return reply(200, { id: made.id })
    }

    const { data: business, error: findError } = await server.from("businesses").select("id, name_key").eq("id", String(body.id)).maybeSingle()
    if (findError) throw findError
    if (!business) throw new Refused("missing")

    if (body.action === "update") {
      const { error } = await server.from("businesses").update(readDetails(body)).eq("id", business.id)
      if (error?.code === "23505") throw new Refused("taken")
      if (error) throw error
    } else if (body.action === "password") {
      const password = checkPassword(body.password, business.name_key)
      const { data: signIn, error } = await server.from("app_users").select("user_id").eq("business_id", business.id).maybeSingle()
      if (error) throw error
      if (!signIn) {
        await addSignIn(business.id, password)
      } else {
        const { error: flagError } = await server.from("app_users").update({ must_change_password: true }).eq("user_id", signIn.user_id)
        if (flagError) throw flagError
        const { error: changeError } = await server.auth.admin.updateUserById(signIn.user_id, { password })
        if (changeError) throw changeError
        const { error: endError } = await server.rpc("end_sessions", { p_user_id: signIn.user_id })
        if (endError) throw endError
      }
    } else if (body.action === "pause" || body.action === "restart") {
      const { error } = await server.from("businesses").update({ is_paused: body.action === "pause" }).eq("id", business.id)
      if (error) throw error
    } else {
      throw new Refused("action")
    }
    return reply(200, { ok: true })
  } catch (error) {
    if (error instanceof Refused) return reply(400, { error: error.message })
    console.error("Admin action failed:", error)
    return reply(500, { error: "server" })
  }
})
