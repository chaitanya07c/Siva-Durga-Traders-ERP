import { useEffect, useRef, useState } from "react"
import { FileText, MessageCircle, X } from "lucide-react"
import { toast } from "sonner"
import { generateProfessionalPDF, type PDFDocumentData } from "@/lib/pdfTemplate"
import { mobileDigits } from "@/lib/phonePeNumber"
import { billMessage, sharePdf, whatsAppLink } from "@/lib/shareBill"
import { supabase } from "@/lib/supabase"
import type { Shop } from "@/types/database"

export type WhatsAppBillRequest = {
  shop: Shop | undefined
  /** Reads the bill. Gives nothing when it could not be read. */
  load: () => Promise<PDFDocumentData | undefined>
}

type Props = WhatsAppBillRequest & {
  lang: "en" | "te"
  onClose: () => void
  onNumberSaved: (shopId: string, whatsapp: string) => void
}

/** Sends a shop's bill to its saved WhatsApp number, or to another number typed here. */
export function WhatsAppBill({ shop, load, lang, onClose, onNumberSaved }: Props) {
  const text = (en: string, te: string) => (lang === "te" ? te : en)
  const saved = mobileDigits(shop?.whatsapp)
  const contact = mobileDigits(shop?.mobile)

  const [number, setNumber] = useState(saved ?? contact ?? "")
  const [remember, setRemember] = useState(false)
  const [sharing, setSharing] = useState(false)
  // undefined = still reading
  const [bill, setBill] = useState<PDFDocumentData | null | undefined>(undefined)
  const firstLoad = useRef(load)

  useEffect(() => {
    let open = true
    firstLoad.current()
      .then(result => { if (open) setBill(result ?? null) })
      .catch(err => {
        console.error("Reading the bill for WhatsApp failed:", err)
        if (open) setBill(null)
      })
    return () => { open = false }
  }, [])

  const digits = mobileDigits(number)
  const message = bill ? billMessage(bill, lang) : ""
  const canSave = !!shop && !!digits && digits !== saved

  const saveNumber = async () => {
    if (!shop || !digits) return
    const { error } = await supabase.from("shops").update({ whatsapp: digits }).eq("id", shop.id)
    if (error) {
      console.error("Saving the WhatsApp number failed:", error)
      toast.error(text("The WhatsApp number was not saved. Please try again.", "వాట్సాప్ నంబర్ సేవ్ కాలేదు. మళ్లీ ప్రయత్నించండి."))
      return
    }
    onNumberSaved(shop.id, digits)
    toast.success(text("WhatsApp number saved", "వాట్సాప్ నంబర్ సేవ్ అయింది"))
  }

  const sendPdf = async () => {
    if (!bill) return
    setSharing(true)
    try {
      const pdf = await generateProfessionalPDF(bill, "blob")
      if (!pdf || await sharePdf(pdf, bill.filename)) return
      await generateProfessionalPDF(bill, "download")
      toast.info(text("The PDF was downloaded. Attach it in WhatsApp.", "PDF డౌన్‌లోడ్ అయింది. దాన్ని వాట్సాప్‌లో జత చేయండి."))
    } finally {
      setSharing(false)
    }
  }

  const note = !number.trim()
    ? text("No number is saved for this shop. Type one.", "ఈ షాపుకు నంబర్ సేవ్ కాలేదు. నంబర్ టైప్ చేయండి.")
    : !digits
      ? text("The number must have 10 digits.", "నంబర్ 10 అంకెలు ఉండాలి.")
      : digits === saved
        ? text("This shop's saved WhatsApp number. Change it to send to someone else.", "ఈ షాపు సేవ్ చేసిన వాట్సాప్ నంబర్. వేరేవారికి పంపడానికి మార్చండి.")
        : digits === contact && !saved
          ? text("No WhatsApp number is saved, so this is the shop's mobile number.", "వాట్సాప్ నంబర్ సేవ్ కాలేదు, కాబట్టి ఇది షాపు మొబైల్ నంబర్.")
          : text("The bill will go to this number.", "బిల్లు ఈ నంబర్‌కు వెళ్తుంది.")

  return (
    <div className="!mt-0 fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="whatsapp-bill-title" className="bg-background w-full max-w-md rounded-2xl shadow-xl modal-height overflow-y-auto p-4 md:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="whatsapp-bill-title" className="text-xl font-bold">{text("Send bill on WhatsApp", "వాట్సాప్‌లో బిల్లు పంపండి")}</h2>
            <p className="text-sm text-muted-foreground">{(lang === "te" && shop?.name_te) || shop?.name}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={text("Close", "మూసివేయండి")} className="p-2 -m-1 rounded-lg hover:bg-muted">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="whatsapp-bill-number" className="block text-sm font-semibold">{text("WhatsApp number", "వాట్సాప్ నంబర్")}</label>
          <input
            id="whatsapp-bill-number"
            type="tel"
            autoComplete="off"
            className="w-full border rounded-lg px-3 py-2 text-lg bg-background"
            value={number}
            onChange={e => setNumber(e.target.value)}
            placeholder="9876543210"
          />
          <p className="text-xs text-muted-foreground">{note}</p>
          {canSave && (
            <label className="flex items-center gap-2 text-sm pt-1">
              <input type="checkbox" className="w-4 h-4 shrink-0" checked={remember} onChange={e => setRemember(e.target.checked)} />
              {text("Save as this shop's WhatsApp number", "ఈ షాపు వాట్సాప్ నంబర్‌గా సేవ్ చేయండి")}
            </label>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="text-sm font-semibold">{text("Message", "సందేశం")}</div>
          <div className="border rounded-lg bg-muted/40 p-3 text-sm whitespace-pre-wrap break-words max-h-48 overflow-y-auto">
            {bill === undefined
              ? text("Preparing the bill...", "బిల్లు తయారవుతోంది...")
              : bill === null
                ? text("The bill could not be read. Close this window and try again.", "బిల్లు చదవలేకపోయాం. ఈ విండో మూసి మళ్లీ ప్రయత్నించండి.")
                : message.replace(/\*/g, "")}
          </div>
        </div>

        {digits && bill ? (
          <a
            href={whatsAppLink(digits, message)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => { if (canSave && remember) void saveNumber() }}
            className="w-full flex items-center justify-center py-3 bg-green-600 hover:bg-green-700 text-white rounded-xl font-semibold transition-colors"
          >
            <MessageCircle className="w-5 h-5 mr-2" /> {text("Open WhatsApp chat", "వాట్సాప్ చాట్ తెరవండి")}
          </a>
        ) : (
          <button type="button" disabled className="w-full flex items-center justify-center py-3 bg-green-600 text-white rounded-xl font-semibold opacity-50">
            <MessageCircle className="w-5 h-5 mr-2" /> {text("Open WhatsApp chat", "వాట్సాప్ చాట్ తెరవండి")}
          </button>
        )}

        <div className="border-t pt-3 space-y-1.5">
          <button
            type="button"
            onClick={sendPdf}
            disabled={!bill || sharing}
            className="w-full flex items-center justify-center py-2.5 border rounded-xl font-medium hover:bg-muted disabled:opacity-50 transition-colors"
          >
            <FileText className="w-5 h-5 mr-2" /> {text("Send as PDF", "PDF గా పంపండి")}
          </button>
          <p className="text-xs text-muted-foreground text-center">
            {text("For a PDF, you choose the person in WhatsApp.", "PDF అయితే, వ్యక్తిని మీరే వాట్సాప్‌లో ఎంచుకోవాలి.")}
          </p>
        </div>
      </div>
    </div>
  )
}
