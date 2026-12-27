import { Smartphone } from "lucide-react"
import { installApp, isAndroid, isInstalledApp, isIPhoneOrIPad, useCanInstall } from "@/lib/installApp"

const text = {
  en: {
    title: "Install the app",
    about: "Put this app on your phone or computer. It opens from its own icon, with the same records and the same sign in.",
    button: "Install app",
    iphone: "On iPhone: open this site in Safari, tap Share, then Add to Home Screen, then Add.",
    android: "On this phone: open this site in Chrome, tap the menu (⋮), then Add to Home screen or Install app.",
    computer: "On this computer: open this site in Chrome or Edge and click the install icon at the end of the address bar.",
  },
  te: {
    title: "యాప్ ఇన్‌స్టాల్ చేయండి",
    about: "ఈ యాప్‌ను మీ ఫోన్ లేదా కంప్యూటర్‌లో పెట్టుకోండి. దాని సొంత ఐకాన్ నుండి తెరుచుకుంటుంది. రికార్డులు, సైన్ ఇన్ అవే ఉంటాయి.",
    button: "యాప్ ఇన్‌స్టాల్",
    iphone: "iPhone లో: ఈ సైట్‌ను Safari లో తెరిచి, Share నొక్కి, Add to Home Screen, తర్వాత Add నొక్కండి.",
    android: "ఈ ఫోన్‌లో: ఈ సైట్‌ను Chrome లో తెరిచి, మెనూ (⋮) నొక్కి, Add to Home screen లేదా Install app నొక్కండి.",
    computer: "ఈ కంప్యూటర్‌లో: ఈ సైట్‌ను Chrome లేదా Edge లో తెరిచి, అడ్రస్ బార్ చివర ఉన్న ఇన్‌స్టాల్ ఐకాన్ నొక్కండి.",
  },
}

/** Offers to install the app. Shows nothing inside the installed app. */
export function InstallApp({ lang, compact = false }: { lang: "en" | "te"; compact?: boolean }) {
  const canInstall = useCanInstall()
  const t = text[lang]
  if (isInstalledApp()) return null

  const steps = isIPhoneOrIPad() ? t.iphone : isAndroid() ? t.android : t.computer

  if (compact) {
    // Sign-in page: a button where the browser allows one, or the steps on an iPhone.
    if (canInstall) {
      return (
        <button type="button" onClick={installApp} className="w-full border rounded-md py-2 text-sm font-medium flex items-center justify-center gap-2 hover:bg-muted">
          <Smartphone className="w-4 h-4" /> {t.button}
        </button>
      )
    }
    return isIPhoneOrIPad() ? <p className="text-xs text-muted-foreground"><b>{t.title}.</b> {steps}</p> : null
  }

  return (
    <div>
      <h2 className="text-lg font-semibold mb-4 border-b pb-2 flex items-center gap-2">
        <Smartphone className="w-5 h-5 text-primary" /> {t.title}
      </h2>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2 text-sm text-muted-foreground">
          <p>{t.about}</p>
          {!canInstall && <p>{steps}</p>}
        </div>
        {canInstall && (
          <button
            onClick={installApp}
            className="shrink-0 bg-primary text-primary-foreground px-4 py-2.5 rounded-lg text-sm font-medium flex items-center justify-center gap-2 hover:bg-primary/90"
          >
            <Smartphone className="w-4 h-4" /> {t.button}
          </button>
        )}
      </div>
    </div>
  )
}
