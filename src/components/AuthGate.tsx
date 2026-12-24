import { useCallback, useEffect, useState } from "react"
import type { ReactNode } from "react"
import { supabase } from "@/lib/supabase"
import { AuthContext, checkAccess } from "@/lib/auth"
import type { AccessResult } from "@/lib/auth"
import { Login } from "@/pages/Login"

type User = { id: string; email: string }

// Only sign this device out, not the person's other devices.
const signOut = async () => {
  await supabase.auth.signOut({ scope: "local" })
}

/** Shows the login screen until an approved person has signed in. */
export function AuthGate({ children }: { children: ReactNode }) {
  // undefined = still finding out, null = signed out
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [access, setAccess] = useState<{ userId: string; result: AccessResult } | null>(null)
  const te = localStorage.getItem("app_lang") === "te"

  useEffect(() => {
    // Fires once on load with any saved session, then on every change.
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const next = session ? { id: session.user.id, email: session.user.email ?? "" } : null
      // Keep the same object when the session is only refreshed, so open forms are not disturbed.
      setUser(prev => (prev && next && prev.id === next.id && prev.email === next.email ? prev : next))
      if (!next) setAccess(null)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const runCheck = useCallback(async (userId: string) => {
    const result = await checkAccess(userId)
    setAccess({ userId, result })
  }, [])

  const userId = user?.id
  useEffect(() => {
    if (!userId) return
    let cancelled = false
    checkAccess(userId).then(result => {
      if (!cancelled) setAccess({ userId, result })
    })
    return () => {
      cancelled = true
    }
  }, [userId])

  if (user === null) return <Login />

  if (!user || !access || access.userId !== user.id) {
    return (
      <div className="min-h-screen flex items-center justify-center text-muted-foreground" role="status">
        {te ? "లోడ్ అవుతోంది..." : "Loading..."}
      </div>
    )
  }

  if (access.result === "denied" || access.result === "error") {
    const denied = access.result === "denied"
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/20 p-4">
        <div className="w-full max-w-sm bg-card border rounded-lg p-6 space-y-4">
          <h1 className="text-xl font-bold text-primary">
            {denied
              ? te ? "ఈ ఖాతాకు అనుమతి లేదు" : "This account does not have access"
              : te ? "కనెక్ట్ కాలేకపోయాము" : "Could not connect"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {denied
              ? te
                ? `${user.email} యాక్సెస్ జాబితాలో లేదు. యజమానిని చేర్చమని అడగండి.`
                : `${user.email} is not on the access list. Ask the owner to add it.`
              : te
                ? "ఇంటర్నెట్ చూసి మళ్లీ ప్రయత్నించండి."
                : "Check your internet connection and try again."}
          </p>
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

  return (
    <AuthContext.Provider value={{ email: user.email, isOwner: access.result === "owner", signOut }}>
      {children}
    </AuthContext.Provider>
  )
}
