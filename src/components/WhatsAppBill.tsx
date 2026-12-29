import { useEffect, useRef, useState } from "react"
import { CheckCircle2, MessageCircle, Share2, X } from "lucide-react"
import { toast } from "sonner"
import { generateProfessionalPDF, type PDFDocumentData } from "@/lib/pdfTemplate"
import { mobileDigits } from "@/lib/phonePeNumber"
import { billFilename, savePdf, sharePdf, whatsAppLink } from "@/lib/shareBill"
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

/**
 * Sends a shop's bill as a PDF to its saved WhatsApp number, or to another number typed here.
 * No link can put a file in a chosen chat, so the PDF is saved and the chat opened in one tap,
 * and the person attaches the PDF there.
 */
export function WhatsAppBill({ shop, load, lang, onClose, onNumberSaved }: Props) {
  const text = (en: string, te: string) => (lang === "te" ? te : en)
  const saved = mobileDigits(shop?.whatsapp)
  const contact = mobileDigits(shop?.mobile)

  const [number, setNumber] = useState(saved ?? contact ?? "")
  const [remember, setRemember] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)
  // undefined = still being made. It is made beforehand, so one tap can save it and open the chat.
  const [pdf, setPdf] = useState<{ file: Blob; name: string } | null | undefined>(undefined)
  const firstLoad = useRef(load)

  useEffect(() => {
    let open = true
    const makePdf = async () => {
      const bill = await firstLoad.current()
      const file = bill && await generateProfessionalPDF(bill, "blob")
      return file ? { file, name: billFilename(bill) } : null
    }
    makePdf()
      .then(result => { if (open) setPdf(result) })
      .catch(err => {
        console.error("Making the bill PDF for WhatsApp failed:", err)
        if (open) setPdf(null)
      })
    return () => { open = false }
  }, [])

  const digits = mobileDigits(number)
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

  const openChat = () => {
    if (!pdf || !digits) return
    savePdf(pdf.file, pdf.name)
    setSentTo(digits)
    if (canSave && remember) void saveNumber()
  }

  const shareAnotherWay = async () => {
    if (!pdf || await sharePdf(pdf.file, pdf.name)) return
    savePdf(pdf.file, pdf.name)
    toast.info(text("The PDF was downloaded. Attach it in WhatsApp.", "PDF డౌన్‌లోడ్ అయింది. దాన్ని వాట్సాప్‌లో జత చేయండి."))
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

        {pdf === null ? (
          <p className="border rounded-lg p-3 text-sm text-red-600">
            {text("The PDF could not be made. Close this window and try again.", "PDF తయారు కాలేదు. ఈ విండో మూసి మళ్లీ ప్రయత్నించండి.")}
          </p>
        ) : (
          <div className="border rounded-lg bg-muted/40 p-3 text-sm space-y-2">
            {sentTo && (
              <p className="flex items-center font-semibold text-green-700">
                <CheckCircle2 className="w-4 h-4 mr-1.5 shrink-0" /> {text("PDF saved, chat opened", "PDF సేవ్ అయింది, చాట్ తెరిచాం")}
              </p>
            )}
            <p>{text("In the WhatsApp chat, tap the attach button (📎 or +), then Document, and choose this file:", "వాట్సాప్ చాట్‌లో అటాచ్ బటన్ (📎 లేదా +) నొక్కి, Document ఎంచుకుని, ఈ ఫైల్‌ను ఎంచుకోండి:")}</p>
            <p className="font-semibold break-words">{pdf ? pdf.name : text("Preparing the PDF...", "PDF తయారవుతోంది...")}</p>
          </div>
        )}

        {digits && pdf ? (
          <a
            href={whatsAppLink(digits)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={openChat}
            className="w-full flex items-center justify-center py-3 bg-green-600 hover:bg-green-700 text-white rounded-xl font-semibold transition-colors"
          >
            <MessageCircle className="w-5 h-5 mr-2 shrink-0" /> {text("Save PDF and open chat", "PDF సేవ్ చేసి చాట్ తెరవండి")}
          </a>
        ) : (
          <button type="button" disabled className="w-full flex items-center justify-center py-3 bg-green-600 text-white rounded-xl font-semibold opacity-50">
            <MessageCircle className="w-5 h-5 mr-2 shrink-0" /> {text("Save PDF and open chat", "PDF సేవ్ చేసి చాట్ తెరవండి")}
          </button>
        )}

        <div className="border-t pt-3 space-y-1.5">
          <button
            type="button"
            onClick={shareAnotherWay}
            disabled={!pdf}
            className="w-full flex items-center justify-center py-2.5 border rounded-xl font-medium hover:bg-muted disabled:opacity-50 transition-colors"
          >
            <Share2 className="w-5 h-5 mr-2 shrink-0" /> {text("Share PDF from a list", "జాబితా నుండి PDF షేర్ చేయండి")}
          </button>
          <p className="text-xs text-muted-foreground text-center">
            {text("The PDF is attached for you, but you choose the person in WhatsApp.", "PDF దానంతట అదే జత అవుతుంది, కానీ వ్యక్తిని మీరే వాట్సాప్‌లో ఎంచుకోవాలి.")}
          </p>
        </div>
      </div>
    </div>
  )
}
