import { useState } from "react"
import { Download, MessageCircle } from "lucide-react"
import { BILL_APP_FILE, canUseBillApp, isBillAppOn, turnBillApp } from "@/lib/billApp"

const text = {
  en: {
    title: "WhatsApp Bills app",
    about: "With this small app, Share via WhatsApp on a shop's bill opens that shop's chat with the PDF ready. You only press Send.",
    step1: "Download the app, open the file and tap Install.",
    step2: "Come back here and tap Turn on.",
    contacts: "The shop's number must be saved in this phone's contacts. If it is not, WhatsApp asks who to send to.",
    download: "Download the app",
    turnOn: "Turn on",
    turnOff: "Turn off",
    on: "On for this phone",
  },
  te: {
    title: "WhatsApp Bills యాప్",
    about: "ఈ చిన్న యాప్ ఉంటే, షాపు బిల్లులో వాట్సాప్ ద్వారా పంచుకోండి నొక్కగానే ఆ షాపు చాట్ PDF తో తెరుచుకుంటుంది. మీరు Send నొక్కితే చాలు.",
    step1: "యాప్‌ను డౌన్‌లోడ్ చేసి, ఫైల్ తెరిచి, Install నొక్కండి.",
    step2: "ఇక్కడికి తిరిగి వచ్చి ఆన్ చేయండి నొక్కండి.",
    contacts: "షాపు నంబర్ ఈ ఫోన్ కాంటాక్ట్స్‌లో సేవ్ అయి ఉండాలి. లేకపోతే ఎవరికి పంపాలో వాట్సాప్ అడుగుతుంది.",
    download: "యాప్ డౌన్‌లోడ్",
    turnOn: "ఆన్ చేయండి",
    turnOff: "ఆఫ్ చేయండి",
    on: "ఈ ఫోన్‌లో ఆన్‌లో ఉంది",
  },
}

/** Settings > General, on Android phones only. */
export function BillAppCard({ lang }: { lang: "en" | "te" }) {
  const [on, setOn] = useState(isBillAppOn)
  const t = text[lang]
  if (!canUseBillApp()) return null

  const turn = (next: boolean) => {
    turnBillApp(next)
    setOn(next)
  }

  return (
    <div>
      <h2 className="text-lg font-semibold mb-4 border-b pb-2 flex items-center gap-2">
        <MessageCircle className="w-5 h-5 text-primary" /> {t.title}
      </h2>
      <div className="space-y-3 text-sm text-muted-foreground">
        <p>{t.about}</p>
        {on ? (
          <p className="font-bold text-green-600">{t.on}</p>
        ) : (
          <ol className="list-decimal pl-5 space-y-1">
            <li>{t.step1}</li>
            <li>{t.step2}</li>
          </ol>
        )}
        <p>{t.contacts}</p>
        <div className="flex flex-wrap gap-2">
          <a
            href={BILL_APP_FILE}
            download
            className="border px-4 py-2.5 rounded-lg font-medium text-foreground flex items-center justify-center gap-2 hover:bg-muted"
          >
            <Download className="w-4 h-4" /> {t.download}
          </a>
          <button
            type="button"
            onClick={() => turn(!on)}
            className={`px-4 py-2.5 rounded-lg font-medium ${on ? "border text-foreground hover:bg-muted" : "bg-primary text-primary-foreground hover:bg-primary/90"}`}
          >
            {on ? t.turnOff : t.turnOn}
          </button>
        </div>
      </div>
    </div>
  )
}
