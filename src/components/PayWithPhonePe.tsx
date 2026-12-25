import { useState } from "react"
import { QRCodeSVG } from "qrcode.react"
import { Copy, Pencil } from "lucide-react"
import { toast } from "sonner"
import { isPhone, isUpiId, upiQrText } from "@/lib/upi"

// The usual daily limit for paying a person by UPI.
const USUAL_UPI_LIMIT = 100000

type Props = {
  lang: "en" | "te"
  /** Who is being paid. PhonePe also shows the name registered with the bank. */
  payeeName: string
  upiId: string | null | undefined
  mobile: string | null | undefined
  amount: number
  /** What to do in this app once PhonePe shows success, because the app cannot see the payment. */
  afterPaying: string
  /** Saves the UPI ID on the shop or worker. Throws if it could not be saved. */
  onSaveUpiId: (upiId: string) => Promise<void>
}

/**
 * Helps pay a shop or worker through PhonePe. A computer shows a QR code to scan. A phone gets
 * buttons that copy the UPI ID or mobile number, because PhonePe declines payments to a person
 * that start from a link on a website.
 */
export function PayWithPhonePe({ lang, payeeName, upiId, mobile, amount, afterPaying, onSaveUpiId }: Props) {
  const text = (en: string, te: string) => (lang === "te" ? te : en)
  const [draft, setDraft] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const onPhone = isPhone()
  const mobileNumber = mobile?.trim() || ""
  const savedId = upiId?.trim() || ""
  const editing = !savedId || draft !== null
  const typed = (draft ?? "").trim()
  const amountLabel = `₹${amount.toLocaleString("en-IN")}`

  const save = async () => {
    setSaving(true)
    try {
      await onSaveUpiId(typed)
      setDraft(null)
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

  const copyButton = "w-full flex items-center justify-center rounded-xl py-3 text-sm font-semibold"
  const mobileButton = onPhone && mobileNumber && amount > 0 && (
    <button type="button" onClick={() => copy(mobileNumber)} className={`${copyButton} border hover:bg-muted`}>
      <Copy className="w-4 h-4 mr-2" />
      {text(`Copy mobile number ${mobileNumber}`, `మొబైల్ నంబర్ ${mobileNumber} కాపీ చేయండి`)}
    </button>
  )

  return (
    <section className="border rounded-xl p-4 space-y-3 bg-card text-foreground" aria-label="PhonePe">
      {editing ? (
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
              onClick={save}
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
          {savedId && (
            <button type="button" onClick={() => setDraft(null)} className="text-xs font-medium underline">
              {text("Keep the saved UPI ID", "సేవ్ చేసిన UPI ID ఉంచండి")}
            </button>
          )}
          {!savedId && mobileButton}
        </div>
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
          ) : onPhone ? (
            <div className="space-y-2">
              <p className="text-sm">{text(`Amount to pay: ${amountLabel}`, `చెల్లించే మొత్తం: ${amountLabel}`)}</p>
              <button type="button" onClick={() => copy(savedId)} className={`${copyButton} text-white bg-[#5f259f] hover:bg-[#4f1f85]`}>
                <Copy className="w-4 h-4 mr-2" />
                {text("Copy UPI ID for PhonePe", "PhonePe కోసం UPI ID కాపీ చేయండి")}
              </button>
              {mobileButton}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              {/* White edge and black squares in every theme, so that phones can read it. */}
              <div className="bg-white p-3 rounded-lg border">
                <QRCodeSVG value={upiQrText({ upiId: savedId, name: payeeName, amount })} size={176} title={text("Payment QR code", "చెల్లింపు QR కోడ్")} />
              </div>
              <p className="text-sm font-medium text-center">
                {text(`Scan with PhonePe on your phone to pay ${amountLabel}`, `${amountLabel} చెల్లించడానికి మీ ఫోన్‌లోని PhonePe తో స్కాన్ చేయండి`)}
              </p>
            </div>
          )}

          {amount > USUAL_UPI_LIMIT && (
            <p className="text-xs text-orange-700 dark:text-orange-300">
              {text(
                "UPI usually allows up to ₹1,00,000 a day. You may need to pay in parts.",
                "UPI లో సాధారణంగా రోజుకు ₹1,00,000 వరకే పంపవచ్చు. విడతలుగా చెల్లించాల్సి రావచ్చు."
              )}
            </p>
          )}
        </>
      )}
      {amount > 0 && (savedId || mobileButton) && <p className="text-xs text-muted-foreground">{afterPaying}</p>}
    </section>
  )
}
