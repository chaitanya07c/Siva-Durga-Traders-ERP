import { useState } from "react"
import type { FormEvent } from "react"
import { Eye, EyeOff } from "lucide-react"
import { supabase } from "@/lib/supabase"
import { InstallApp } from "@/components/InstallApp"
import { setRememberMe } from "@/lib/authStorage"
import { signInBusiness } from "@/lib/auth"
import type { SignInError } from "@/lib/auth"
import logoMark from "@/assets/logo-mark.png"
import logoTagline from "@/assets/logo-tagline.png"

const text = {
  en: {
    title: "Sign in to your business",
    adminTitle: "Admin sign in",
    toAdmin: "Admin",
    toBusiness: "Back to business sign in",
    business: "Business name",
    email: "Email",
    password: "Password",
    show: "Show password",
    hide: "Hide password",
    remember: "Remember me",
    submit: "Sign in",
    busy: "Signing in...",
    wrong: "The business name or password is not correct.",
    wrongAdmin: "The email or password is not correct.",
    paused: "This business is paused. Your data is safe. Ask Chaituu..👻👻",
    unconfirmed: "This account is not confirmed yet. Ask Chaituu..👻👻",
    many: "Too many attempts. Wait 15 minutes and try again.",
    network: "Could not sign in. Check your internet connection and try again.",
    help: "New business, or forgot your password? Ask Chaituu..👻👻",
  },
  te: {
    title: "మీ వ్యాపారంలోకి సైన్ ఇన్",
    adminTitle: "అడ్మిన్ సైన్ ఇన్",
    toAdmin: "అడ్మిన్",
    toBusiness: "వ్యాపారం సైన్ ఇన్‌కు తిరిగి వెళ్ళండి",
    business: "వ్యాపారం పేరు",
    email: "ఈమెయిల్",
    password: "పాస్‌వర్డ్",
    show: "పాస్‌వర్డ్ చూపించు",
    hide: "పాస్‌వర్డ్ దాచు",
    remember: "నన్ను గుర్తుంచుకో",
    submit: "సైన్ ఇన్ చేయండి",
    busy: "సైన్ ఇన్ అవుతోంది...",
    wrong: "వ్యాపారం పేరు లేదా పాస్‌వర్డ్ సరైనది కాదు.",
    wrongAdmin: "ఈమెయిల్ లేదా పాస్‌వర్డ్ సరైనది కాదు.",
    paused: "ఈ వ్యాపారం ఆపివేయబడింది. మీ డేటా భద్రంగా ఉంది. చైతూ..👻👻 ని అడగండి.",
    unconfirmed: "ఈ ఖాతా ఇంకా నిర్ధారించబడలేదు. చైతూ..👻👻 ని అడగండి.",
    many: "చాలా ప్రయత్నాలు జరిగాయి. 15 నిమిషాలు ఆగి మళ్లీ ప్రయత్నించండి.",
    network: "సైన్ ఇన్ కాలేదు. ఇంటర్నెట్ చూసి మళ్లీ ప్రయత్నించండి.",
    help: "కొత్త వ్యాపారమా? పాస్‌వర్డ్ మర్చిపోయారా? చైతూ..👻👻 ని అడగండి.",
  },
}

type ErrorKey = SignInError | "wrongAdmin"

export function Login() {
  const [lang, setLang] = useState<"en" | "te">(() =>
    localStorage.getItem("app_lang") === "te" ? "te" : "en"
  )
  const [asAdmin, setAsAdmin] = useState(false)
  const [who, setWho] = useState("") // business name, or the admin's email
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [remember, setRemember] = useState(true)
  const [busy, setBusy] = useState(false)
  const [errorKey, setErrorKey] = useState<ErrorKey | null>(null)
  const t = text[lang]

  const chooseLang = (next: "en" | "te") => {
    localStorage.setItem("app_lang", next)
    setLang(next)
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErrorKey(null)
    setRememberMe(remember)
    // On success AuthGate notices the new session and opens the app.
    if (!asAdmin) {
      setErrorKey(await signInBusiness(who, password))
      setBusy(false)
      return
    }
    const { error } = await supabase.auth.signInWithPassword({ email: who.trim(), password })
    if (error) {
      if (error.code === "invalid_credentials") setErrorKey("wrongAdmin")
      else if (error.code === "email_not_confirmed") setErrorKey("unconfirmed")
      else if (error.status === 429) setErrorKey("many")
      else setErrorKey("network")
    }
    setBusy(false)
  }

  const inputClass =
    "w-full px-3 py-2 bg-background border rounded-md text-base focus:outline-none focus:ring-2 focus:ring-primary/50"

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/20 p-4">
      <form onSubmit={handleSubmit} className="w-full max-w-sm bg-card border rounded-lg p-6 space-y-5">
        <div>
          <img src={logoMark} alt="" width={236} height={480} className="h-16 w-auto mx-auto" />
          <img src={logoTagline} alt="Empty Bottles & Recycling" width={560} height={37} className="w-[180px] h-auto mx-auto mt-3" />
          <h1 className="mt-4 text-center text-lg font-bold">{asAdmin ? t.adminTitle : t.title}</h1>
        </div>

        <div className="space-y-1">
          <label htmlFor="login-who" className="text-sm font-medium">{asAdmin ? t.email : t.business}</label>
          <input
            id="login-who"
            type={asAdmin ? "email" : "text"}
            autoComplete="username"
            required
            value={who}
            onChange={e => setWho(e.target.value)}
            className={inputClass}
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="login-password" className="text-sm font-medium">{t.password}</label>
          <div className="relative">
            <input
              id="login-password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              value={password}
              onChange={e => setPassword(e.target.value)}
              className={`${inputClass} pr-11`}
            />
            <button
              type="button"
              onClick={() => setShowPassword(v => !v)}
              aria-label={showPassword ? t.hide : t.show}
              className="absolute inset-y-0 right-0 px-3 text-muted-foreground hover:text-foreground"
            >
              {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm cursor-pointer w-fit">
          <input
            type="checkbox"
            checked={remember}
            onChange={e => setRemember(e.target.checked)}
            className="h-4 w-4 accent-primary"
          />
          {t.remember}
        </label>

        {errorKey && <p role="alert" className="text-sm text-red-600">{t[errorKey]}</p>}

        <button
          type="submit"
          disabled={busy}
          className="w-full bg-primary text-primary-foreground rounded-md py-2.5 font-medium disabled:opacity-60"
        >
          {busy ? t.busy : t.submit}
        </button>

        <p className="text-xs text-muted-foreground">{t.help}</p>

        <InstallApp lang={lang} compact />

        <div className="flex gap-4 border-t pt-4 text-sm">
          <button type="button" onClick={() => chooseLang("en")} aria-pressed={lang === "en"} className={lang === "en" ? "font-semibold" : "text-muted-foreground"}>
            English
          </button>
          <button type="button" onClick={() => chooseLang("te")} aria-pressed={lang === "te"} className={lang === "te" ? "font-semibold" : "text-muted-foreground"}>
            తెలుగు
          </button>
          <button type="button" onClick={() => { setAsAdmin(v => !v); setWho(""); setPassword(""); setErrorKey(null) }} className="ml-auto text-muted-foreground">
            {asAdmin ? t.toBusiness : t.toAdmin}
          </button>
        </div>
      </form>
    </div>
  )
}
