import { useState } from "react"
import type { FormEvent } from "react"
import { Eye, EyeOff } from "lucide-react"
import { supabase } from "@/lib/supabase"
import { setRememberMe } from "@/lib/authStorage"
import logoMark from "@/assets/logo-mark.png"
import logoName from "@/assets/logo-name.png"

const text = {
  en: {
    title: "Sign in",
    email: "Email",
    password: "Password",
    show: "Show password",
    hide: "Hide password",
    remember: "Remember me",
    submit: "Sign in",
    busy: "Signing in...",
    wrong: "The email or password is not correct.",
    unconfirmed: "This account is not confirmed yet. Ask Chaituu..👻👻",
    many: "Too many attempts. Wait a few minutes and try again.",
    network: "Could not sign in. Check your internet connection and try again.",
    help: "No account, or forgot your password? Ask Chaituu..👻👻",
  },
  te: {
    title: "సైన్ ఇన్",
    email: "ఈమెయిల్",
    password: "పాస్‌వర్డ్",
    show: "పాస్‌వర్డ్ చూపించు",
    hide: "పాస్‌వర్డ్ దాచు",
    remember: "నన్ను గుర్తుంచుకో",
    submit: "సైన్ ఇన్ చేయండి",
    busy: "సైన్ ఇన్ అవుతోంది...",
    wrong: "ఈమెయిల్ లేదా పాస్‌వర్డ్ సరైనది కాదు.",
    unconfirmed: "ఈ ఖాతా ఇంకా నిర్ధారించబడలేదు. చైతూ..👻👻 ని అడగండి.",
    many: "చాలా ప్రయత్నాలు జరిగాయి. కొన్ని నిమిషాలు ఆగి మళ్లీ ప్రయత్నించండి.",
    network: "సైన్ ఇన్ కాలేదు. ఇంటర్నెట్ చూసి మళ్లీ ప్రయత్నించండి.",
    help: "ఖాతా లేదా? పాస్‌వర్డ్ మర్చిపోయారా? చైతూ..👻👻 ని అడగండి.",
  },
}

type ErrorKey = "wrong" | "unconfirmed" | "many" | "network"

export function Login() {
  const [lang, setLang] = useState<"en" | "te">(() =>
    localStorage.getItem("app_lang") === "te" ? "te" : "en"
  )
  const [email, setEmail] = useState("")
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
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) {
      if (error.code === "invalid_credentials") setErrorKey("wrong")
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
          <div className="flex items-center justify-center gap-3">
            <img src={logoMark} alt="" width={236} height={480} className="h-14 w-auto" />
            <img src={logoName} alt="Siva Durga Traders" width={768} height={170} className="w-[200px] h-auto" />
          </div>
          <h1 className="mt-4 text-center text-sm text-muted-foreground">{t.title}</h1>
        </div>

        <div className="space-y-1">
          <label htmlFor="login-email" className="text-sm font-medium">{t.email}</label>
          <input
            id="login-email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={e => setEmail(e.target.value)}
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

        <div className="flex gap-4 border-t pt-4 text-sm">
          <button type="button" onClick={() => chooseLang("en")} aria-pressed={lang === "en"} className={lang === "en" ? "font-semibold" : "text-muted-foreground"}>
            English
          </button>
          <button type="button" onClick={() => chooseLang("te")} aria-pressed={lang === "te"} className={lang === "te" ? "font-semibold" : "text-muted-foreground"}>
            తెలుగు
          </button>
        </div>
      </form>
    </div>
  )
}
