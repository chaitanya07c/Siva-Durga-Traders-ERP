import { isUpiId, upiQrText } from "./upi"

/** A shop's or worker's own payment QR code, as read from a photo. */
export type UpiQr = {
  upiId: string
  /** The name inside the QR code. Often general, such as "PhonePeMerchant". */
  name: string
  /** The exact text of the QR code. */
  raw: string
  /**
   * Signed QR codes cannot be changed: the signature covers every field, and payment apps
   * decline a QR code whose signature does not match. The amount must be typed in the app.
   */
  signed: boolean
}

export type UpiQrProblem = "not-upi" | "one-time"

// Bharat QR codes hold fields as a 2-digit tag, a 2-digit length and the value.
const readTags = (text: string): Map<string, string> | null => {
  const tags = new Map<string, string>()
  let at = 0
  while (at < text.length) {
    const head = text.slice(at, at + 4)
    if (!/^\d{4}$/.test(head)) return null
    const end = at + 4 + Number(head.slice(2))
    if (end > text.length) return null
    tags.set(head.slice(0, 2), text.slice(at + 4, end))
    at = end
  }
  return tags
}

const parseBharatQr = (raw: string): UpiQr | UpiQrProblem => {
  const tags = readTags(raw)
  if (!tags) return "not-upi"
  for (let tag = 26; tag <= 51; tag++) {
    const account = readTags(tags.get(String(tag)) ?? "")
    const upiId = account?.get("01")
    if (account?.get("00")?.toUpperCase() === "A000000524" && upiId && isUpiId(upiId)) {
      return tags.has("54") ? "one-time" : { upiId, name: tags.get("59")?.trim() ?? "", raw, signed: false }
    }
  }
  return "not-upi"
}

export const parseUpiQr = (text: string): UpiQr | UpiQrProblem => {
  const raw = text.trim()
  if (raw.startsWith("000201")) return parseBharatQr(raw)
  if (!/^upi:\/\/pay\/?\?/i.test(raw)) return "not-upi"

  const params = new URLSearchParams(raw.slice(raw.indexOf("?") + 1))
  const upiId = params.get("pa")?.trim() ?? ""
  if (!isUpiId(upiId)) return "not-upi"
  // An amount inside means the QR code was made for one bill, so it must not be saved.
  if (Number(params.get("am")) > 0) return "one-time"
  return { upiId, name: params.get("pn")?.trim() ?? "", raw, signed: Boolean(params.get("sign")) }
}

/** The saved QR code, but only while it still belongs to the saved UPI ID. */
export const savedUpiQr = (raw: string | null | undefined, upiId: string): UpiQr | null => {
  if (!raw) return null
  const qr = parseUpiQr(raw)
  return typeof qr === "object" && qr.upiId.toLowerCase() === upiId.trim().toLowerCase() ? qr : null
}

/** The same QR code with the amount filled in. Do not use it for a signed QR code. */
export const upiQrWithAmount = (qr: UpiQr, payeeName: string, amount: number) => {
  if (!/^upi:/i.test(qr.raw)) return upiQrText({ upiId: qr.upiId, name: qr.name || payeeName, amount })
  // Every other field stays exactly as the shop's QR code has it.
  const start = qr.raw.indexOf("?") + 1
  const kept = qr.raw.slice(start).split("&").filter(part => part && !/^(am|cu)=/i.test(part))
  return `${qr.raw.slice(0, start)}${kept.join("&")}&am=${amount.toFixed(2)}&cu=INR`
}
