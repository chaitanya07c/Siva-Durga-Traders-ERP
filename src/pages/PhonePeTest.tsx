import { useState } from "react"
import { useOutletContext } from "react-router-dom"
import { QRCodeSVG } from "qrcode.react"
import { toast } from "sonner"
import { isUpiId, upiQrText } from "@/lib/upi"

const TEST_AMOUNT = 1

/**
 * A trial page, opened only by its address (/phonepe-test) and not in the menu.
 * It shows whether PhonePe accepts a QR code made by this website.
 * Nothing typed here is saved.
 */
export function PhonePeTest() {
  const { lang } = useOutletContext<{ lang: "en" | "te" }>()
  const [upiId, setUpiId] = useState("")
  const [name, setName] = useState("")
  const [mobile, setMobile] = useState("")

  const text = (en: string, te: string) => (lang === "te" ? te : en)
  const validId = isUpiId(upiId)
  const ready = validId && name.trim() !== ""

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value.trim())
      toast.success(text("Copied. Open PhonePe and paste it in the search box.", "కాపీ అయింది. PhonePe తెరిచి సెర్చ్ బాక్స్‌లో పేస్ట్ చేయండి."))
    } catch {
      toast.error(text("Could not copy.", "కాపీ కాలేదు."))
    }
  }

  const inputClass = "w-full border rounded-md px-3 py-2 text-base bg-background"
  const labelClass = "block text-sm font-medium mb-1"
  const copyButton = "w-full border rounded-md py-3 text-sm font-medium hover:bg-muted disabled:opacity-50"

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

      <div className="bg-card border rounded-lg p-4 space-y-4">
        <div>
          <label htmlFor="upi-id" className={labelClass}>{text("Their UPI ID", "వారి UPI ID")}</label>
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
          <label htmlFor="payee-name" className={labelClass}>{text("Their name", "వారి పేరు")}</label>
          <input id="payee-name" className={inputClass} value={name} onChange={e => setName(e.target.value)} autoComplete="off" />
        </div>
        <div>
          <label htmlFor="payee-mobile" className={labelClass}>{text("Their mobile number (optional)", "వారి మొబైల్ నంబర్ (ఐచ్ఛికం)")}</label>
          <input id="payee-mobile" type="tel" className={inputClass} value={mobile} onChange={e => setMobile(e.target.value)} autoComplete="off" />
        </div>
      </div>

      <div className="bg-card border rounded-lg p-4 space-y-3">
        <h3 className="font-semibold">{text("Test 1: on a computer, scan the QR code", "పరీక్ష 1: కంప్యూటర్‌లో QR కోడ్ స్కాన్ చేయండి")}</h3>
        {ready ? (
          <div className="flex flex-col items-center gap-2">
            {/* White edge and black squares in every theme, so that phones can read it. */}
            <div className="bg-white p-3 rounded-lg border">
              <QRCodeSVG value={upiQrText({ upiId, name, amount: TEST_AMOUNT })} size={200} title={text("Payment QR code", "చెల్లింపు QR కోడ్")} />
            </div>
            <p className="text-sm text-center">
              {text("Scan it with PhonePe on your phone to pay ₹1.", "₹1 చెల్లించడానికి మీ ఫోన్‌లోని PhonePe తో స్కాన్ చేయండి.")}
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {text("Fill in the UPI ID and name to see the QR code.", "QR కోడ్ చూడటానికి UPI ID, పేరు నమోదు చేయండి.")}
          </p>
        )}
      </div>

      <div className="bg-card border rounded-lg p-4 space-y-2">
        <h3 className="font-semibold">{text("Test 2: on your phone, copy and paste in PhonePe", "పరీక్ష 2: ఫోన్‌లో కాపీ చేసి PhonePe లో పేస్ట్ చేయండి")}</h3>
        <button disabled={!validId} onClick={() => copy(upiId)} className={copyButton}>
          {text("Copy the UPI ID", "UPI ID కాపీ చేయండి")}
        </button>
        <button disabled={mobile.trim() === ""} onClick={() => copy(mobile)} className={copyButton}>
          {text("Copy the mobile number", "మొబైల్ నంబర్ కాపీ చేయండి")}
        </button>
      </div>

      <p className="text-sm text-muted-foreground">
        {text("Check the name in PhonePe before you enter your PIN.", "PIN వేసే ముందు PhonePe లో పేరు సరిచూడండి.")}
      </p>
    </div>
  )
}
