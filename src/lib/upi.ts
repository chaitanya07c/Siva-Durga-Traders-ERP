export type UpiPayment = { upiId: string; name: string; amount: number }

const UPI_ID = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,63}$/

export const isUpiId = (value: string) => UPI_ID.test(value.trim())

const payQuery = ({ upiId, name, amount }: UpiPayment) =>
  // The @ in the UPI ID stays as it is, because some payment apps do not decode %40.
  `pa=${upiId.trim()}&pn=${encodeURIComponent(name.trim())}&am=${amount.toFixed(2)}&cu=INR`

/** Lets the phone choose the payment app. */
export const upiLink = (payment: UpiPayment) => `upi://pay?${payQuery(payment)}`

/** Opens PhonePe itself. Android names the app in the link; iPhone uses PhonePe's own link type. */
export const phonePeLink = (payment: UpiPayment, isAndroid: boolean) =>
  isAndroid
    ? `intent://pay?${payQuery(payment)}#Intent;scheme=upi;package=com.phonepe.app;end`
    : `phonepe://pay?${payQuery(payment)}`

/**
 * Which kind of phone this is. In "Desktop site" mode a phone's browser reports itself as a
 * Linux or Mac computer, so a touch screen on either of those also counts as a phone.
 */
export const phoneType = (): "android" | "iphone" | null => {
  const { userAgent, maxTouchPoints } = navigator
  if (/Android/i.test(userAgent)) return "android"
  if (/iPhone|iPad|iPod/i.test(userAgent)) return "iphone"
  if (maxTouchPoints > 0 && /Linux/i.test(userAgent)) return "android"
  if (maxTouchPoints > 1 && /Macintosh/i.test(userAgent)) return "iphone"
  return null
}
