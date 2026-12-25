import { useCallback, useEffect, useState } from "react"
import type { ReactNode } from "react"
import { useNavigate } from "react-router-dom"
import { supabase } from "@/lib/supabase"
import { AuthContext, checkAccess } from "@/lib/auth"
import type { Access } from "@/lib/auth"
import { setBusiness } from "@/lib/business"
import type { Business } from "@/lib/business"
import { getViewedBusinessId, setViewedBusinessId } from "@/lib/viewing"
import { AdminPage } from "@/pages/AdminPage"
import { ChoosePassword } from "@/pages/ChoosePassword"
import { Login } from "@/pages/Login"

type User = { id: string; email: string }
type Checked = { userId: string; access: Access; viewed: Business | null }

// Only sign this device out, not the person's other devices.
const signOut = async () => {
  setViewedBusinessId(null)
  await supabase.auth.signOut({ scope: "local" })
}

const check = async (userId: string): Promise<Checked> => {
  const access = await checkAccess(userId)
  let viewed: Business | null = null
  const viewedId = getViewedBusinessId()
  if (access.kind === "admin" && viewedId) {
    // The page was refreshed while looking at a business.
    const { data } = await supabase.from("businesses").select("*").eq("id", viewedId).maybeSingle()
    viewed = data
  }
  if (!viewed && access.kind !== "error") setViewedBusinessId(null)
  return { userId, access, viewed }
}

/** Shows the login screen, the admin page, or the app with one business's records. */
export function AuthGate({ children }: { children: ReactNode }) {
  // undefined = still finding out, null = signed out
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [checked, setChecked] = useState<Checked | null>(null)
  const navigate = useNavigate()
  const te = localStorage.getItem("app_lang") === "te"

  useEffect(() => {
    // Fires once on load with any saved session, then on every change.
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const next = session ? { id: session.user.id, email: session.user.email ?? "" } : null
      // Keep the same object when the session is only refreshed, so open forms are not disturbed.
      setUser(prev => (prev && next && prev.id === next.id && prev.email === next.email ? prev : next))
      if (!next) setChecked(null)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const runCheck = useCallback(async (userId: string) => {
    setChecked(await check(userId))
  }, [])

  const userId = user?.id
  useEffect(() => {
    if (!userId) return
    let cancelled = false
    check(userId).then(result => {
      if (!cancelled) setChecked(result)
    })
    return () => {
      cancelled = true
    }
  }, [userId])

  const access = checked?.access
  const business = access?.kind === "business" ? access.business : checked?.viewed ?? null
  // The pages and the PDF code below read it while they are drawn.
  setBusiness(user ? business : null)

  useEffect(() => {
    document.title = business?.name ?? "Empty Bottles & Recycling"
  }, [business])

  if (user === null) return <Login />

  if (!user || !checked || !access || checked.userId !== user.id) {
    return (
      <div className="min-h-screen flex items-center justify-center text-muted-foreground" role="status">
        {te ? "లోడ్ అవుతోంది..." : "Loading..."}
      </div>
    )
  }

  if (access.kind === "admin") {
    const view = (next: Business | null) => {
      setViewedBusinessId(next?.id ?? null)
      setChecked({ ...checked, viewed: next })
      navigate("/")
    }
    if (!business) return <AdminPage onOpen={view} onSignOut={signOut} />
    return (
      <AuthContext.Provider key={business.id} value={{ isOwner: false, stopViewing: () => view(null), signOut }}>
        {children}
      </AuthContext.Provider>
    )
  }

  if (access.kind !== "business") {
    const text = {
      denied: te
        ? ["ఈ ఖాతాకు అనుమతి లేదు", "ఈ ఖాతా యాక్సెస్ జాబితాలో లేదు. చైతూ..👻👻 ని అడగండి."]
        : ["This account does not have access", "This account is not on the access list. Ask Chaituu..👻👻"],
      paused: te
        ? ["ఈ వ్యాపారం ఆపివేయబడింది", "మీ డేటా భద్రంగా ఉంది. మళ్లీ ప్రారంభించడానికి చైతూ..👻👻 ని అడగండి."]
        : ["This business is paused", "Your data is safe. To start again, ask Chaituu..👻👻"],
      error: te
        ? ["కనెక్ట్ కాలేకపోయాము", "ఇంటర్నెట్ చూసి మళ్లీ ప్రయత్నించండి."]
        : ["Could not connect", "Check your internet connection and try again."],
    }[access.kind]
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/20 p-4">
        <div className="w-full max-w-sm bg-card border rounded-lg p-6 space-y-4">
          <h1 className="text-xl font-bold text-primary">{text[0]}</h1>
          <p className="text-sm text-muted-foreground">{text[1]}</p>
          <div className="flex gap-2">
            <button
              onClick={() => runCheck(user.id)}
              className="flex-1 bg-primary text-primary-foreground rounded-md py-2 text-sm font-medium"
            >
              {te ? "మళ్లీ ప్రయత్నించండి" : "Try again"}
            </button>
            <button onClick={signOut} className="flex-1 border rounded-md py-2 text-sm font-medium">
              {te ? "సైన్ అవుట్" : "Sign out"}
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (access.mustChangePassword) {
    return <ChoosePassword business={access.business} onDone={() => runCheck(user.id)} onSignOut={signOut} />
  }

  return (
    <AuthContext.Provider value={{ isOwner: access.isOwner, stopViewing: null, signOut }}>
      {children}
    </AuthContext.Provider>
  )
}
