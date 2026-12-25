import { useState } from "react"
import type { FormEvent } from "react"
import logoMark from "@/assets/logo-mark.png"
import { BusinessName } from "@/components/BusinessLogo"
import type { Business } from "@/lib/business"
import { supabase } from "@/lib/supabase"

const text = {
  en: {
    title: "Choose your own password",
    why: "The first password was given to you by someone else. Choose one that only you know.",
    password: "New password",
    again: "New password again",
    rule: "At least 10 characters. Do not use your business name.",
    show: "Show passwords",
    submit: "Save and continue",
    busy: "Saving...",
    short: "The password needs at least 10 characters.",
    guess: "Do not use your business name in the password.",
    differ: "The two passwords are not the same.",
    same: "This is the password you were given. Choose a different one.",
    failed: "The password could not be saved. Try again.",
    signOut: "Sign out",
  },
  te: {
    title: "మీ సొంత పాస్‌వర్డ్ ఎంచుకోండి",
    why: "మొదటి పాస్‌వర్డ్ వేరేవారు ఇచ్చారు. మీకు మాత్రమే తెలిసినది ఎంచుకోండి.",
    password: "కొత్త పాస్‌వర్డ్",
    again: "కొత్త పాస్‌వర్డ్ మళ్లీ",
    rule: "కనీసం 10 అక్షరాలు. మీ వ్యాపారం పేరు వాడకండి.",
    show: "పాస్‌వర్డ్‌లు చూపించు",
    submit: "సేవ్ చేసి కొనసాగండి",
    busy: "సేవ్ అవుతోంది...",
    short: "పాస్‌వర్డ్‌లో కనీసం 10 అక్షరాలు ఉండాలి.",
    guess: "పాస్‌వర్డ్‌లో మీ వ్యాపారం పేరు వాడకండి.",
    differ: "రెండు పాస్‌వర్డ్‌లు ఒకేలా లేవు.",
    same: "ఇది మీకు ఇచ్చిన పాస్‌వర్డ్. వేరేది ఎంచుకోండి.",
    failed: "పాస్‌వర్డ్ సేవ్ కాలేదు. మళ్లీ ప్రయత్నించండి.",
    signOut: "సైన్ అవుట్",
  },
}

/** Shown the first time a business signs in, and after the admin gives it a new password. */
export function ChoosePassword({ business, onDone, onSignOut }: { business: Business; onDone: () => Promise<void>; onSignOut: () => void }) {
  const t = text[localStorage.getItem("app_lang") === "te" ? "te" : "en"]
  const [password, setPassword] = useState("")
  const [again, setAgain] = useState("")
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (password.length < 10) return setError(t.short)
    if (password.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "").includes(business.name_key)) return setError(t.guess)
    if (password !== again) return setError(t.differ)
    setBusy(true)
    setError("")
    const { error: changeError } = await supabase.auth.updateUser({ password })
    const { error: noteError } = changeError ? { error: null } : await supabase.rpc("password_changed")
    if (changeError || noteError) {
      console.error("Password change failed:", changeError ?? noteError)
      setError(changeError?.code === "same_password" ? t.same : t.failed)
      setBusy(false)
      return
    }
    await onDone()
  }

  const inputClass = "w-full px-3 py-2 bg-background border rounded-md text-base focus:outline-none focus:ring-2 focus:ring-primary/50"

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/20 p-4">
      <form onSubmit={handleSubmit} className="w-full max-w-sm bg-card border rounded-lg p-6 space-y-5">
        <div className="flex items-center justify-center gap-3">
          <img src={logoMark} alt="" width={236} height={480} className="h-14 w-auto" />
          <BusinessName name={business.name} width={200} />
        </div>
        <div className="space-y-1">
          <h1 className="text-lg font-bold">{t.title}</h1>
          <p className="text-sm text-muted-foreground">{t.why}</p>
        </div>
        <div className="space-y-1">
          <label htmlFor="new-password" className="text-sm font-medium">{t.password}</label>
          <input id="new-password" type={show ? "text" : "password"} autoComplete="new-password" required maxLength={72}
            value={password} onChange={e => setPassword(e.target.value)} className={inputClass} />
          <p className="text-xs text-muted-foreground">{t.rule}</p>
        </div>
        <div className="space-y-1">
          <label htmlFor="new-password-again" className="text-sm font-medium">{t.again}</label>
          <input id="new-password-again" type={show ? "text" : "password"} autoComplete="new-password" required maxLength={72}
            value={again} onChange={e => setAgain(e.target.value)} className={inputClass} />
        </div>
        <label className="flex items-center gap-2 text-sm cursor-pointer w-fit">
          <input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} className="h-4 w-4 accent-primary" />
          {t.show}
        </label>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <button type="submit" disabled={busy} className="w-full bg-primary text-primary-foreground rounded-md py-2.5 font-medium disabled:opacity-60">
          {busy ? t.busy : t.submit}
        </button>
        <button type="button" onClick={onSignOut} className="text-sm text-muted-foreground">{t.signOut}</button>
      </form>
    </div>
  )
}
