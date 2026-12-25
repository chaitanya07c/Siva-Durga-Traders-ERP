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
