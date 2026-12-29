import { useRef, useState } from "react"
import { QRCodeSVG } from "qrcode.react"
import { Copy, Download, Pencil } from "lucide-react"
import { toast } from "sonner"
import { isPhone, isUpiId, upiQrText } from "@/lib/upi"
import { savePaymentQr } from "@/lib/savePaymentQr"
import { savedUpiQr, upiQrWithAmount } from "@/lib/upiQr"
import type { UpiQr } from "@/lib/upiQr"
import { AddUpiQr } from "./AddUpiQr"
import { PhonePeNumber } from "./PhonePeNumber"

// The usual daily limit for paying a person by UPI.
const USUAL_UPI_LIMIT = 100000
// Since April 2025 a QR picture opened from the gallery can pay a business that is not verified
// only up to this amount. Scanning with the camera does not have this limit.
const SAVED_QR_LIMIT = 2000

type Props = {
  lang: "en" | "te"
  /** Who is being paid. PhonePe also shows the name registered with the bank. */
  payeeName: string
  upiId: string | null | undefined
  /** The text of their own QR code, if it was added from a photo. */
  upiQr: string | null | undefined
  phonePeNumber: string | null | undefined
  mobile: string | null | undefined
  amount: number
  /** What to do in this app once PhonePe shows success, because the app cannot see the payment. */
  afterPaying: string
  /** Saves the UPI ID on the shop or worker. Throws if it could not be saved. */
  onSaveUpiId: (upiId: string, upiQr: string | null) => Promise<void>
  /** Saves or clears the PhonePe number. Throws if it could not be saved. */
  onSavePhonePeNumber: (phonePeNumber: string | null) => Promise<void>
}

/**
 * Helps pay a shop or worker through PhonePe with a QR code to scan. On a phone the QR code can
 * also be saved as a picture and opened in PhonePe, and the UPI ID can be copied. The PhonePe or
 * contact number can always be copied.
 * There is no direct link, because PhonePe declines payments to a person that start from a website.
 */
export function PayWithPhonePe({ lang, payeeName, upiId, upiQr, phonePeNumber, mobile, amount, afterPaying, onSaveUpiId, onSavePhonePeNumber }: Props) {
  const text = (en: string, te: string) => (lang === "te" ? te : en)
  const [draft, setDraft] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [scanned, setScanned] = useState<UpiQr | null>(null)
  const [showOriginal, setShowOriginal] = useState(false)
  const qrImage = useRef<SVGSVGElement>(null)

  const onPhone = isPhone()
  const hasNumber = Boolean(phonePeNumber?.trim() || mobile?.trim())
  const savedId = upiId?.trim() || ""
  // The UPI ID is optional: a number is enough to pay, so its box opens only when asked for.
  const editing = draft !== null || (!savedId && !hasNumber)
  const ownQr = savedUpiQr(upiQr, savedId)
  // A signed QR code only works unchanged, so its amount has to be typed in PhonePe.
  const original = ownQr && (ownQr.signed || showOriginal) ? ownQr : null
  const qrText = original
    ? original.raw
    : ownQr
      ? upiQrWithAmount(ownQr, payeeName, amount)
      : upiQrText({ upiId: savedId, name: payeeName, amount })
  const typed = (draft ?? "").trim()
  const amountLabel = `₹${amount.toLocaleString("en-IN")}`

  const save = async (newId: string, newQr: string | null) => {
    setSaving(true)
    try {
      await onSaveUpiId(newId, newQr)
      setDraft(null)
      setScanned(null)
      setShowOriginal(false)
      toast.success(text("UPI ID saved", "UPI ID సేవ్ అయింది"))
    } catch (err) {
      console.error("Saving the UPI ID failed:", err)
      toast.error(text("The UPI ID was not saved. Please try again.", "UPI ID సేవ్ కాలేదు. మళ్లీ ప్రయత్నించండి."))
    } finally {
      setSaving(false)
    }
  }

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      toast.success(text(`Copied. Paste it in PhonePe's search and pay ${amountLabel}.`, `కాపీ అయింది. PhonePe సెర్చ్‌లో పేస్ట్ చేసి ${amountLabel} చెల్లించండి.`))
    } catch {
      toast.error(text("Could not copy.", "కాపీ కాలేదు."))
    }
  }

  const savePicture = async () => {
    if (!qrImage.current) return
    try {
      const saved = await savePaymentQr({
        qr: qrImage.current,
        // A code without the amount inside says so, so that nobody expects it to be filled in.
        lines: [payeeName, original ? `Type ${amountLabel}` : amountLabel],
        filename: `${payeeName.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "Payment"}-QR-${amount}.png`,
      })
      if (saved) toast.success(text("QR picture saved. In PhonePe, open the scanner and choose it from the gallery.", "QR చిత్రం సేవ్ అయింది. PhonePe స్కానర్ తెరిచి, గ్యాలరీ నుండి దాన్ని ఎంచుకోండి."))
    } catch (err) {
      console.error("Saving the QR picture failed:", err)
      toast.error(text("The QR picture was not saved. Take a screenshot instead.", "QR చిత్రం సేవ్ కాలేదు. బదులుగా స్క్రీన్‌షాట్ తీయండి."))
    }
  }

  const copyButton = "w-full flex items-center justify-center rounded-xl py-3 text-sm font-semibold"
  const numberPart = !scanned && (
    <div className={savedId ? "border-t pt-3" : "space-y-2"}>
      <PhonePeNumber lang={lang} phonePeNumber={phonePeNumber} mobile={mobile} onCopy={copy} onSave={onSavePhonePeNumber} />
      {!savedId && hasNumber && amount > 0 && (
        <p className="text-sm">
          {text(`Copy the number, paste it in PhonePe's search and pay ${amountLabel}.`, `నంబర్ కాపీ చేసి, PhonePe సెర్చ్‌లో పేస్ట్ చేసి ${amountLabel} చెల్లించండి.`)}
        </p>
      )}
    </div>
  )

  return (
    <section className="border rounded-xl p-4 space-y-3 bg-card text-foreground" aria-label="PhonePe">
      {!savedId && numberPart}
      {scanned ? (
        <div className="space-y-3" role="status">
          <p className="text-sm font-semibold">{text(`Is this the QR code of ${payeeName}?`, `ఇది ${payeeName} QR కోడేనా?`)}</p>
          <dl className="text-sm space-y-1 break-all">
            <div><dt className="inline text-muted-foreground">{text("Name in the QR code: ", "QR కోడ్‌లోని పేరు: ")}</dt><dd className="inline font-semibold">{scanned.name || text("none", "లేదు")}</dd></div>
            <div><dt className="inline text-muted-foreground">UPI ID: </dt><dd className="inline font-semibold">{scanned.upiId}</dd></div>
          </dl>
          <div className="flex gap-2">
            <button type="button" onClick={() => setScanned(null)} className="flex-1 border rounded-lg py-2.5 text-sm font-semibold hover:bg-muted">
              {text("No", "కాదు")}
            </button>
            <button
              type="button"
              onClick={() => save(scanned.upiId, scanned.raw)}
              disabled={saving}
              className="flex-1 rounded-lg py-2.5 bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50"
            >
              {text("Yes, save it", "అవును, సేవ్ చేయండి")}
            </button>
          </div>
        </div>
      ) : editing ? (
        <div className="space-y-2">
          <label htmlFor="pay-upi-id" className="block text-sm font-semibold">
            {text(`UPI ID of ${payeeName}`, `${payeeName} UPI ID`)}
          </label>
          <div className="flex gap-2">
            <input
              id="pay-upi-id"
              className="flex-1 min-w-0 border rounded-lg px-3 py-2 text-base bg-background"
              value={draft ?? ""}
              onChange={e => setDraft(e.target.value)}
              placeholder="name@ybl"
              inputMode="email"
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
            />
            <button
              type="button"
              onClick={() => save(typed, null)}
              disabled={!isUpiId(typed) || saving}
              className="px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50"
            >
              {text("Save", "సేవ్")}
            </button>
          </div>
          <p className="text-xs text-muted-foreground">
            {typed && !isUpiId(typed)
              ? text("A UPI ID looks like name@ybl, with no spaces.", "UPI ID name@ybl లాగా ఉంటుంది, ఖాళీలు ఉండకూడదు.")
              : text("Save it once to pay them through PhonePe.", "ఒకసారి సేవ్ చేస్తే PhonePe తో చెల్లించవచ్చు.")}
          </p>
          <p className="text-sm">{text("Or add their QR code:", "లేదా వారి QR కోడ్ జోడించండి:")}</p>
          <AddUpiQr lang={lang} onFound={setScanned} />
          {(savedId || hasNumber) && (
            <button type="button" onClick={() => setDraft(null)} className="text-xs font-medium underline">
              {savedId ? text("Keep the saved UPI ID", "సేవ్ చేసిన UPI ID ఉంచండి") : text("Cancel", "రద్దు చేయండి")}
            </button>
          )}
        </div>
      ) : !savedId ? (
        <button type="button" onClick={() => setDraft("")} className={`${copyButton} border hover:bg-muted`}>
          {text("Add UPI ID or QR code (optional)", "UPI ID లేదా QR కోడ్ జోడించండి (ఐచ్ఛికం)")}
        </button>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="min-w-0 break-all">
              <span className="text-muted-foreground">UPI ID: </span>
              <span className="font-semibold">{savedId}</span>
            </span>
            <span className="flex shrink-0">
              <button type="button" onClick={() => setDraft(savedId)} className="p-2 rounded hover:bg-muted" aria-label={text("Change the UPI ID", "UPI ID మార్చండి")}>
                <Pencil className="w-4 h-4" />
              </button>
            </span>
          </div>

          {amount <= 0 ? (
            <p className="text-sm text-muted-foreground">{text("Enter an amount to pay.", "చెల్లించే మొత్తం నమోదు చేయండి.")}</p>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <p className="text-sm font-medium text-center">
                {onPhone
                  ? original
                    ? text(`Scan from another phone, or save the picture and open it in PhonePe. Then type ${amountLabel}.`, `వేరే ఫోన్‌తో స్కాన్ చేయండి, లేదా చిత్రం సేవ్ చేసి PhonePe లో తెరవండి. తర్వాత ${amountLabel} టైప్ చేయండి.`)
                    : text(`To pay ${amountLabel}, scan from another phone, or save the picture and open it in PhonePe.`, `${amountLabel} చెల్లించడానికి వేరే ఫోన్‌తో స్కాన్ చేయండి, లేదా చిత్రం సేవ్ చేసి PhonePe లో తెరవండి.`)
                  : original
                    ? text(`Scan with PhonePe on your phone, then type ${amountLabel}`, `మీ ఫోన్‌లోని PhonePe తో స్కాన్ చేసి, ${amountLabel} టైప్ చేయండి`)
                    : text(`Scan with PhonePe on your phone to pay ${amountLabel}`, `${amountLabel} చెల్లించడానికి మీ ఫోన్‌లోని PhonePe తో స్కాన్ చేయండి`)}
              </p>
              {/* White edge and black squares in every theme, so that phones can read it. */}
              <div className="bg-white p-3 rounded-lg border">
                <QRCodeSVG ref={qrImage} value={qrText} size={qrText.length > 150 ? 232 : 176} title={text("Payment QR code", "చెల్లింపు QR కోడ్")} />
              </div>
              {ownQr && !ownQr.signed && (
                <button type="button" onClick={() => setShowOriginal(!showOriginal)} className="text-xs font-medium underline">
                  {showOriginal
                    ? text("Fill in the amount for me", "మొత్తం నింపిన QR చూపించండి")
                    : text("Does PhonePe refuse it? Show their original QR code", "PhonePe తిరస్కరిస్తోందా? వారి అసలు QR కోడ్ చూపించండి")}
                </button>
              )}
              {onPhone && (
                <div className="w-full space-y-2 pt-1">
                  <button type="button" onClick={savePicture} className={`${copyButton} text-white bg-[#5f259f] hover:bg-[#4f1f85]`}>
                    <Download className="w-4 h-4 mr-2 shrink-0" />
                    {text("Save QR picture", "QR చిత్రం సేవ్ చేయండి")}
                  </button>
                  {amount > SAVED_QR_LIMIT && (
                    <p className="text-xs text-orange-700 dark:text-orange-300">
                      {text(
                        "Above ₹2,000, a saved picture may be refused for some shops. Then scan from another phone, or copy the UPI ID.",
                        "₹2,000 దాటితే, కొన్ని షాపులకు సేవ్ చేసిన చిత్రం తిరస్కరించవచ్చు. అప్పుడు వేరే ఫోన్‌తో స్కాన్ చేయండి, లేదా UPI ID కాపీ చేయండి."
                      )}
                    </p>
                  )}
                  <button type="button" onClick={() => copy(savedId)} className={`${copyButton} border hover:bg-muted`}>
                    <Copy className="w-4 h-4 mr-2 shrink-0" />
                    {text("Copy UPI ID for PhonePe", "PhonePe కోసం UPI ID కాపీ చేయండి")}
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
      {savedId && numberPart}
      {!scanned && amount > USUAL_UPI_LIMIT && (
        <p className="text-xs text-orange-700 dark:text-orange-300">
          {text(
            "UPI usually allows up to ₹1,00,000 a day. You may need to pay in parts.",
            "UPI లో సాధారణంగా రోజుకు ₹1,00,000 వరకే పంపవచ్చు. విడతలుగా చెల్లించాల్సి రావచ్చు."
          )}
        </p>
      )}
      {!scanned && amount > 0 && (savedId || hasNumber) && <p className="text-xs text-muted-foreground">{afterPaying}</p>}
    </section>
  )
}
