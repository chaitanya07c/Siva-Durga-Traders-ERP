/** The 10 digits of an Indian mobile number, or null. Accepts spaces, dashes, +91 and a leading 0. */
export const mobileDigits = (value: string | null | undefined): string | null => {
  const text = value?.trim() ?? ""
  if (!/^\+?[\d\s()-]+$/.test(text)) return null
  const digits = text.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "")
  return /^[6-9]\d{9}$/.test(digits) ? digits : null
}

export const badPhonePeNumber = (lang: "en" | "te") =>
  lang === "te" ? "PhonePe నంబర్ 10 అంకెలు ఉండాలి." : "The PhonePe number must have 10 digits."
