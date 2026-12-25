import { useCallback, useEffect, useState } from "react"
import type { FormEvent } from "react"
import { Eye, KeyRound, LogOut, Pause, Pencil, Play, Plus } from "lucide-react"
import { toast } from "sonner"
import logoMark from "@/assets/logo-mark.png"
import { BusinessName } from "@/components/BusinessLogo"
import type { Business } from "@/lib/business"
import { listBusinesses, runAdminAction } from "@/lib/businessAdmin"
import { formatDate } from "@/lib/utils"

const text = {
  en: {
    admin: "Admin", businesses: "Businesses", add: "Add a business", edit: "Edit", newPassword: "New password",
    pause: "Pause", restart: "Restart", open: "Open records", signOut: "Sign out", active: "Active", paused: "Paused",
    owner: "Owner", lastSignIn: "Last signed in", never: "Never", loading: "Loading...", retry: "Try again",
    loadFailed: "The businesses could not be loaded.",
    note: "Open records shows a business's bills, payments, shops and workers for you to view. Pausing stops its use of the app and keeps all its data.",
    name: "Business name", nameHelp: "They sign in with this name. No two businesses can have the same one.",
    ownerName: "Owner name", phone: "Phone number", address: "Address", billHelp: "Owner name, phone and address are printed on bills. Use English letters.",
    firstPassword: "First password", passwordHelp: "At least 10 characters, without the business name. They choose their own when they sign in.",
    logo: "Their logo", logoHelp: "The bottle is the same for everyone. Only the name changes.",
    save: "Save", saving: "Saving...", cancel: "Cancel", renameHelp: "If you change the name, they must sign in with the new name.",
    pauseAsk: (n: string) => `Pause ${n}? They cannot use the app until you restart it. Their data is kept.`,
    added: "Business added. Give them the name and the first password.", saved: "Saved",
    passwordSaved: "New password saved. Give it to them. Their devices are signed out.",
    errors: {
      name: "Enter the business name.", english: "Use English letters only. The PDF bills cannot print Telugu here yet.",
      taken: "Another business already has this name.", short: "The password needs at least 10 characters.",
      guess: "Do not use the business name in the password.", denied: "You are not signed in as admin. Sign in again.",
    } as Record<string, string>,
    failed: "It could not be saved. Try again.",
  },
  te: {
    admin: "అడ్మిన్", businesses: "వ్యాపారాలు", add: "వ్యాపారం చేర్చండి", edit: "మార్చండి", newPassword: "కొత్త పాస్‌వర్డ్",
    pause: "ఆపండి", restart: "మళ్లీ ప్రారంభించండి", open: "రికార్డులు చూడండి", signOut: "సైన్ అవుట్", active: "నడుస్తోంది", paused: "ఆపివేయబడింది",
    owner: "యజమాని", lastSignIn: "చివరిగా సైన్ ఇన్", never: "ఇంకా లేదు", loading: "లోడ్ అవుతోంది...", retry: "మళ్లీ ప్రయత్నించండి",
    loadFailed: "వ్యాపారాలను చూపించలేకపోయాము.",
    note: "రికార్డులు చూడండి నొక్కితే ఆ వ్యాపారం బిల్లులు, చెల్లింపులు, దుకాణాలు, పనివారిని చూడవచ్చు. ఆపితే వారు యాప్ వాడలేరు, కానీ డేటా అంతా ఉంటుంది.",
    name: "వ్యాపారం పేరు", nameHelp: "వారు ఈ పేరుతో సైన్ ఇన్ అవుతారు. రెండు వ్యాపారాలకు ఒకే పేరు ఉండకూడదు.",
    ownerName: "యజమాని పేరు", phone: "ఫోన్ నంబర్", address: "చిరునామా", billHelp: "యజమాని పేరు, ఫోన్, చిరునామా బిల్లులపై వస్తాయి. ఇంగ్లీష్ అక్షరాలు వాడండి.",
    firstPassword: "మొదటి పాస్‌వర్డ్", passwordHelp: "కనీసం 10 అక్షరాలు, వ్యాపారం పేరు లేకుండా. సైన్ ఇన్ అయ్యాక వారు సొంతది ఎంచుకుంటారు.",
    logo: "వారి లోగో", logoHelp: "సీసా అందరికీ ఒకటే. పేరు మాత్రమే మారుతుంది.",
    save: "సేవ్", saving: "సేవ్ అవుతోంది...", cancel: "రద్దు", renameHelp: "పేరు మారిస్తే వారు కొత్త పేరుతో సైన్ ఇన్ అవ్వాలి.",
    pauseAsk: (n: string) => `${n} ని ఆపాలా? మళ్లీ ప్రారంభించే వరకు వారు యాప్ వాడలేరు. వారి డేటా ఉంటుంది.`,
    added: "వ్యాపారం చేర్చబడింది. పేరు, మొదటి పాస్‌వర్డ్ వారికి ఇవ్వండి.", saved: "సేవ్ అయింది",
    passwordSaved: "కొత్త పాస్‌వర్డ్ సేవ్ అయింది. అది వారికి ఇవ్వండి. వారి ఫోన్లలో సైన్ అవుట్ అయింది.",
    errors: {
      name: "వ్యాపారం పేరు రాయండి.", english: "ఇంగ్లీష్ అక్షరాలు మాత్రమే వాడండి. PDF బిల్లులపై తెలుగు ఇంకా రాదు.",
      taken: "ఈ పేరు మరో వ్యాపారానికి ఉంది.", short: "పాస్‌వర్డ్‌లో కనీసం 10 అక్షరాలు ఉండాలి.",
      guess: "పాస్‌వర్డ్‌లో వ్యాపారం పేరు వాడకండి.", denied: "మీరు అడ్మిన్‌గా సైన్ ఇన్ కాలేదు. మళ్లీ సైన్ ఇన్ అవ్వండి.",
    } as Record<string, string>,
    failed: "సేవ్ కాలేదు. మళ్లీ ప్రయత్నించండి.",
  },
}

type Editing = { kind: "add" } | { kind: "edit" | "password"; business: Business }

const button = "inline-flex items-center justify-center gap-1.5 min-h-11 px-3 rounded-md text-sm font-medium border bg-card hover:bg-muted disabled:opacity-60"
const primary = "inline-flex items-center justify-center gap-1.5 min-h-11 px-4 rounded-md text-sm font-medium bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-60"

export function AdminPage({ onOpen, onSignOut }: { onOpen: (business: Business) => void; onSignOut: () => void }) {
  const [lang, setLang] = useState<"en" | "te">(() => (localStorage.getItem("app_lang") === "te" ? "te" : "en"))
  const t = text[lang]
  // null = loading, "failed" = could not be read
  const [businesses, setBusinesses] = useState<Business[] | null | "failed">(null)
  const [editing, setEditing] = useState<Editing | null>(null)
  const [busyId, setBusyId] = useState("")

  const load = useCallback(
    () =>
      listBusinesses().then(setBusinesses, error => {
        console.error("Businesses could not be loaded:", error)
        setBusinesses("failed")
      }),
    []
  )
  useEffect(() => {
    load()
  }, [load])

  const togglePause = async (business: Business) => {
    if (!business.is_paused && !confirm(t.pauseAsk(business.name))) return
    setBusyId(business.id)
    const problem = await runAdminAction({ action: business.is_paused ? "restart" : "pause", id: business.id })
    if (problem) toast.error(t.errors[problem] ?? t.failed)
    await load()
    setBusyId("")
  }

  const chooseLang = () => {
    const next = lang === "en" ? "te" : "en"
    localStorage.setItem("app_lang", next)
    setLang(next)
  }

  return (
    <div className="min-h-screen bg-muted/20">
      <header className="min-h-16 border-b bg-card flex items-center gap-3 px-4 md:px-6">
        <img src={logoMark} alt="" width={236} height={480} className="h-11 w-auto" />
        <span className="flex-1 font-bold">{t.admin}</span>
        <button onClick={chooseLang} className="min-h-11 px-2 text-sm">{lang === "en" ? "తెలుగు" : "English"}</button>
        <button onClick={onSignOut} className="min-h-11 px-2 text-sm inline-flex items-center gap-1.5">
          <LogOut className="w-4 h-4" aria-hidden="true" /> {t.signOut}
        </button>
      </header>

      <main className="max-w-5xl mx-auto p-4 md:p-6 space-y-5">
        {editing ? (
          <BusinessForm
            key={lang}
            t={t}
            editing={editing}
            onClose={() => setEditing(null)}
            onSaved={() => {
              setEditing(null)
              load()
            }}
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-2xl font-bold">{t.businesses}</h1>
              <button onClick={() => setEditing({ kind: "add" })} className={primary}>
                <Plus className="w-4 h-4" aria-hidden="true" /> {t.add}
              </button>
            </div>

            {businesses === null && <p role="status" className="text-muted-foreground">{t.loading}</p>}
            {businesses === "failed" && (
              <div className="bg-card border rounded-lg p-4 flex flex-wrap items-center gap-3">
                <p role="alert">{t.loadFailed}</p>
                <button onClick={load} className={button}>{t.retry}</button>
              </div>
            )}
            {Array.isArray(businesses) && (
              <ul className="space-y-3">
                {businesses.map(b => (
                  <li key={b.id} className="bg-card border rounded-lg p-4 flex flex-wrap items-center gap-x-6 gap-y-3">
                    <div className="flex-1 basis-60 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-semibold break-words">{b.name}</h2>
                        <span className={`text-xs font-semibold rounded-full px-2 py-0.5 ${b.is_paused ? "bg-orange-100 text-orange-900" : "bg-green-100 text-green-900"}`}>
                          {b.is_paused ? t.paused : t.active}
                        </span>
                      </div>
                      <p className="text-sm text-muted-foreground break-words">
                        {b.owner_name && <>{t.owner}: {b.owner_name}<br /></>}
                        {t.lastSignIn}: {b.last_sign_in ? formatDate(b.last_sign_in) : t.never}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button onClick={() => onOpen(b)} className={primary}><Eye className="w-4 h-4" aria-hidden="true" /> {t.open}</button>
                      <button onClick={() => setEditing({ kind: "edit", business: b })} className={button}><Pencil className="w-4 h-4" aria-hidden="true" /> {t.edit}</button>
                      <button onClick={() => setEditing({ kind: "password", business: b })} className={button}><KeyRound className="w-4 h-4" aria-hidden="true" /> {t.newPassword}</button>
                      <button onClick={() => togglePause(b)} disabled={busyId === b.id} className={button}>
                        {b.is_paused ? <Play className="w-4 h-4" aria-hidden="true" /> : <Pause className="w-4 h-4" aria-hidden="true" />}
                        {b.is_paused ? t.restart : t.pause}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-sm text-muted-foreground max-w-2xl">{t.note}</p>
          </>
        )}
      </main>
    </div>
  )
}

function BusinessForm({ t, editing, onClose, onSaved }: { t: (typeof text)["en"]; editing: Editing; onClose: () => void; onSaved: () => void }) {
  const old = editing.kind === "add" ? null : editing.business
  const [details, setDetails] = useState({
    name: old?.name ?? "", owner_name: old?.owner_name ?? "", phone: old?.phone ?? "", address: old?.address ?? "",
  })
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError("")
    const problem = await runAdminAction(
      editing.kind === "add" ? { action: "create", ...details, password }
        : editing.kind === "edit" ? { action: "update", id: editing.business.id, ...details }
        : { action: "password", id: editing.business.id, password }
    )
    setBusy(false)
    if (problem) return setError(t.errors[problem] ?? t.failed)
    toast.success(editing.kind === "add" ? t.added : editing.kind === "edit" ? t.saved : t.passwordSaved, { duration: 8000 })
    onSaved()
  }

  const field = (id: keyof typeof details, label: string, max: number, help?: string, required = false) => (
    <div className="space-y-1">
      <label htmlFor={`business-${id}`} className="text-sm font-medium">{label}</label>
      <input id={`business-${id}`} value={details[id]} maxLength={max} required={required} type={id === "phone" ? "tel" : "text"}
        onChange={e => setDetails({ ...details, [id]: e.target.value })}
        className="w-full px-3 py-2 bg-background border rounded-md text-base focus:outline-none focus:ring-2 focus:ring-primary/50" />
      {help && <p className="text-xs text-muted-foreground">{help}</p>}
    </div>
  )

  return (
    <>
      <h1 className="text-2xl font-bold break-words">
        {editing.kind === "add" ? t.add : `${editing.kind === "edit" ? t.edit : t.newPassword}: ${old!.name}`}
      </h1>
      <div className="flex flex-wrap items-start gap-5">
        <form onSubmit={handleSubmit} className="flex-1 basis-80 min-w-0 bg-card border rounded-lg p-5 space-y-4">
          {editing.kind !== "password" && (
            <>
              {field("name", t.name, 60, editing.kind === "add" ? t.nameHelp : t.renameHelp, true)}
              {field("owner_name", t.ownerName, 60)}
              {field("phone", t.phone, 30)}
              {field("address", t.address, 120, t.billHelp)}
            </>
          )}
          {editing.kind !== "edit" && (
            <div className="space-y-1">
              <label htmlFor="business-password" className="text-sm font-medium">{editing.kind === "add" ? t.firstPassword : t.newPassword}</label>
              {/* Shown as typed: the admin has to pass it on. */}
              <input id="business-password" value={password} required minLength={10} maxLength={72} autoComplete="off" autoCapitalize="none" spellCheck={false}
                onChange={e => setPassword(e.target.value)}
                className="w-full px-3 py-2 bg-background border rounded-md text-base font-mono focus:outline-none focus:ring-2 focus:ring-primary/50" />
              <p className="text-xs text-muted-foreground">{t.passwordHelp}</p>
            </div>
          )}
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className={primary}>{busy ? t.saving : t.save}</button>
            <button type="button" onClick={onClose} className={button}>{t.cancel}</button>
          </div>
        </form>
        {editing.kind !== "password" && (
          <section className="flex-1 basis-72 min-w-0 bg-card border rounded-lg p-5 space-y-4">
            <h2 className="font-semibold">{t.logo}</h2>
            <div className="flex items-center justify-center gap-3 py-3">
              <img src={logoMark} alt="" width={236} height={480} className="h-16 w-auto shrink-0" />
              <BusinessName name={details.name} width={200} tagline />
            </div>
            <p className="text-sm text-muted-foreground">{t.logoHelp}</p>
          </section>
        )}
      </div>
    </>
  )
}
