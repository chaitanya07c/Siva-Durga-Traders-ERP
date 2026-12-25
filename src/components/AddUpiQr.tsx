import { useRef, useState } from "react"
import { Camera, ImageUp } from "lucide-react"
import { toast } from "sonner"
import { readQrImage } from "@/lib/readQrImage"
import { isPhone } from "@/lib/upi"
import { parseUpiQr } from "@/lib/upiQr"
import type { UpiQr } from "@/lib/upiQr"

type Props = {
  lang: "en" | "te"
  onFound: (qr: UpiQr) => void
}

/** Buttons that read a payment QR code from a photo. The photo itself is not saved. */
export function AddUpiQr({ lang, onFound }: Props) {
  const text = (en: string, te: string) => (lang === "te" ? te : en)
  const [reading, setReading] = useState(false)
  const cameraInput = useRef<HTMLInputElement>(null)
  const photoInput = useRef<HTMLInputElement>(null)

  const read = async (input: HTMLInputElement) => {
    const file = input.files?.[0]
    input.value = "" // so that the same photo can be chosen again
    if (!file) return
    setReading(true)
    try {
      const found = await readQrImage(file)
      const qr = found && parseUpiQr(found)
      if (!qr) {
        toast.error(text("No QR code could be read. Try a closer, sharper photo.", "QR కోడ్ చదవలేకపోయాము. దగ్గరగా, స్పష్టంగా ఉన్న ఫోటో ప్రయత్నించండి."))
      } else if (qr === "not-upi") {
        toast.error(text("This is not a UPI payment QR code.", "ఇది UPI చెల్లింపు QR కోడ్ కాదు."))
      } else if (qr === "one-time") {
        toast.error(text("This QR code is for one bill only. Use the shop's regular QR code, without an amount.", "ఈ QR కోడ్ ఒక్క బిల్లుకు మాత్రమే. మొత్తం లేని, ఎప్పుడూ వాడే QR కోడ్ వాడండి."))
      } else {
        onFound(qr)
      }
    } catch (err) {
      console.error("Reading the QR photo failed:", err)
      toast.error(text("This photo could not be opened. Try another one.", "ఈ ఫోటో తెరవలేకపోయాము. వేరేది ప్రయత్నించండి."))
    } finally {
      setReading(false)
    }
  }

  const buttonClass = "flex-1 flex items-center justify-center border rounded-lg px-3 py-2.5 text-sm font-semibold hover:bg-muted disabled:opacity-50"

  return (
    <div className="flex gap-2">
      <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={e => read(e.currentTarget)} />
      <input ref={photoInput} type="file" accept="image/*" className="hidden" onChange={e => read(e.currentTarget)} />
      {isPhone() && (
        <button type="button" disabled={reading} onClick={() => cameraInput.current?.click()} className={buttonClass}>
          <Camera className="w-4 h-4 mr-2 shrink-0" />
          {text("Take QR photo", "QR ఫోటో తీయండి")}
        </button>
      )}
      <button type="button" disabled={reading} onClick={() => photoInput.current?.click()} className={buttonClass}>
        <ImageUp className="w-4 h-4 mr-2 shrink-0" />
        {reading ? text("Reading...", "చదువుతోంది...") : text("Choose QR photo", "QR ఫోటో ఎంచుకోండి")}
      </button>
    </div>
  )
}
