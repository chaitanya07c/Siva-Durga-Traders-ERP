import { useState } from "react"
import { useOutletContext } from "react-router-dom"
import { toast } from "sonner"
import { isUpiId, phonePeLink, upiLink } from "@/lib/upi"

const TEST_AMOUNT = 1

/**
 * A trial page, opened only by its address (/phonepe-test) and not in the menu.
 * It shows whether PhonePe accepts a payment started from this website.
 * Nothing typed here is saved.
 */
export function PhonePeTest() {
  const { lang } = useOutletContext<{ lang: "en" | "te" }>()
  const [upiId, setUpiId] = useState("")
  const [name, setName] = useState("")

  const text = (en: string, te: string) => (lang === "te" ? te : en)
  const isAndroid = /Android/i.test(navigator.userAgent)
  const isPhone = isAndroid || /iPhone|iPad|iPod/i.test(navigator.userAgent)
  const validId = isUpiId(upiId)
  const ready = validId && name.trim() !== ""
  const payment = { upiId, name, amount: TEST_AMOUNT }

  const open = (link: string) => {
    window.location.href = link
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(upiId.trim())
      toast.success(text("UPI ID copied. Now open PhonePe and paste it.", "UPI ID కాపీ అయింది. ఇప్పుడు PhonePe తెరిచి పేస్ట్ చేయండి."))
    } catch {
      toast.error(text("Could not copy. Please copy the UPI ID by hand.", "కాపీ కాలేదు. UPI ID ని మీరే కాపీ చేయండి."))
    }
  }

  const inputClass = "w-full border rounded-md px-3 py-2 text-base bg-background"
  const otherButton = "w-full border rounded-md py-3 text-sm font-medium hover:bg-muted disabled:opacity-50"

  return (
    <div className="max-w-md mx-auto space-y-4">
      <div>
        <h2 className="text-2xl font-bold">{text("PhonePe test", "PhonePe పరీక్ష")}</h2>
        <p className="text-sm text-muted-foreground mt-1">
          {text(
            "Sends ₹1 to someone you know. Nothing here is saved in your records.",
            "మీకు తెలిసిన వారికి ₹1 పంపుతుంది. ఇక్కడ ఏదీ మీ రికార్డుల్లో సేవ్ కాదు."
          )}
        </p>
      </div>

      {!isPhone && (
        <p className="border rounded-md bg-card p-3 text-sm" role="status">
          {text("Open this page on the phone that has PhonePe.", "PhonePe ఉన్న ఫోన్‌లో ఈ పేజీ తెరవండి.")}
        </p>
      )}

      <div className="bg-card border rounded-lg p-4 space-y-4">
        <div>
          <label htmlFor="upi-id" className="block text-sm font-medium mb-1">{text("Their UPI ID", "వారి UPI ID")}</label>
          <input
            id="upi-id"
            className={inputClass}
            value={upiId}
            onChange={e => setUpiId(e.target.value)}
            placeholder="name@ybl"
            inputMode="email"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
          />
          {upiId.trim() !== "" && !validId && (
            <p className="text-sm text-destructive mt-1">
              {text("A UPI ID looks like name@ybl, with no spaces.", "UPI ID name@ybl లాగా ఉంటుంది, ఖాళీలు ఉండకూడదు.")}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="payee-name" className="block text-sm font-medium mb-1">{text("Their name", "వారి పేరు")}</label>
          <input id="payee-name" className={inputClass} value={name} onChange={e => setName(e.target.value)} autoComplete="off" />
        </div>

        <button
          disabled={!ready || !isPhone}
          onClick={() => open(phonePeLink(payment, isAndroid))}
          className="w-full bg-primary text-primary-foreground rounded-md py-3 text-base font-semibold disabled:opacity-50"
        >
          {text("1. Pay ₹1 with PhonePe", "1. PhonePe తో ₹1 చెల్లించండి")}
        </button>

        <div className="border-t pt-4 space-y-2">
          <p className="text-sm text-muted-foreground">
            {text("Only if button 1 does not work:", "బటన్ 1 పని చేయకపోతే మాత్రమే:")}
          </p>
          <button disabled={!ready || !isPhone} onClick={() => open(upiLink(payment))} className={otherButton}>
            {text("2. Pay ₹1 and choose the app", "2. యాప్ ఎంచుకుని ₹1 చెల్లించండి")}
          </button>
          <button disabled={!validId} onClick={copy} className={otherButton}>
            {text("3. Copy the UPI ID", "3. UPI ID కాపీ చేయండి")}
          </button>
        </div>
      </div>

      <p className="text-sm text-muted-foreground">
        {text(
          "Check the name in PhonePe before you enter your PIN. If button 1 paid the ₹1, do not press button 2.",
          "PIN వేసే ముందు PhonePe లో పేరు సరిచూడండి. బటన్ 1 తో ₹1 వెళ్లిపోతే, బటన్ 2 నొక్కకండి."
        )}
      </p>
    </div>
  )
}
