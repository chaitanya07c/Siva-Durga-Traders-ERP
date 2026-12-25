import { useState } from "react"
import { AddUpiQr } from "./AddUpiQr"

type Props = {
  id: string
  lang: "en" | "te"
  upiId: string | null | undefined
  labelClass: string
  inputClass: string
  /** upiQr is the text of the scanned QR code, or null when the UPI ID was typed. */
  onChange: (upiId: string, upiQr: string | null) => void
}

/** The UPI ID box in the shop and worker forms, filled by typing or from a QR photo. */
export function UpiIdField({ id, lang, upiId, labelClass, inputClass, onChange }: Props) {
  const text = (en: string, te: string) => (lang === "te" ? te : en)
  const [nameInQr, setNameInQr] = useState<string | null>(null)

  return (
    <div className="space-y-2">
      <label htmlFor={id} className={labelClass}>{text("UPI ID (for PhonePe)", "UPI ID (PhonePe)")}</label>
      <input
        id={id}
        type="text"
        inputMode="email"
        autoCapitalize="none"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        placeholder="name@ybl"
        className={inputClass}
        value={upiId || ""}
        onChange={e => {
          setNameInQr(null)
          onChange(e.target.value, null)
        }}
      />
      <AddUpiQr
        lang={lang}
        onFound={qr => {
          setNameInQr(qr.name)
          onChange(qr.upiId, qr.raw)
        }}
      />
      {nameInQr !== null && (
        <p className="text-xs text-muted-foreground" role="status">
          {nameInQr
            ? text(`Read from the QR code. The name in it is "${nameInQr}". Check it before you save.`, `QR కోడ్ నుండి చదివాము. అందులోని పేరు "${nameInQr}". సేవ్ చేసే ముందు సరిచూడండి.`)
            : text("Read from the QR code. Check the UPI ID before you save.", "QR కోడ్ నుండి చదివాము. సేవ్ చేసే ముందు UPI ID సరిచూడండి.")}
        </p>
      )}
    </div>
  )
}
