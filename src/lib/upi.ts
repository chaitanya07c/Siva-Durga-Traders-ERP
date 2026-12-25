export type UpiPayment = { upiId: string; name: string; amount: number }

const UPI_ID = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,63}$/

export const isUpiId = (value: string) => UPI_ID.test(value.trim())

/**
 * The text inside a UPI payment QR code. Use it only for a QR code, not as a button link:
 * PhonePe declines payments to a person's UPI ID that start from a link on a website.
 */
export const upiQrText = ({ upiId, name, amount }: UpiPayment) =>
  // The @ in the UPI ID stays as it is, because some payment apps do not decode %40.
  `upi://pay?pa=${upiId.trim()}&pn=${encodeURIComponent(name.trim())}&am=${amount.toFixed(2)}&cu=INR`
