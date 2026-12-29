import { businessName } from "./business"
import { formatQuantity, type PDFDocumentData } from "./pdfTemplate"

const rupees = (value: number) => `₹${new Intl.NumberFormat("en-IN").format(value || 0)}`

/** Longer links than this may be refused on the way to WhatsApp. */
const LONGEST_LINK = 6000

const writeMessage = (bill: PDFDocumentData, lang: "en" | "te", withItems: boolean) => {
  const text = (en: string, te: string) => (lang === "te" ? te : en)
  const { overallAmount, advanceAmount = 0, partialPaid, balanceAmount, amountDue = balanceAmount, paymentHistory = [] } = bill.paymentSummary
  // The same payments as on the PDF.
  const paid = paymentHistory.reduce((sum, h) => sum + (Number(h.amount) || 0), 0) || partialPaid || 0

  const bills = bill.bills.map(b =>
    [
      // The first line on the left is the shop's name, and the right side has the bill number and date.
      `*${(b.metadataLeft[0] ?? "").replace(/^Shop Name: /, "")}*`,
      b.metadataRight.join(" | "),
      ...(withItems
        ? b.items.map(i => `• ${i.name}: ${formatQuantity(i.name, i.quantity, i.unit)} × ${rupees(i.rate)} = ${rupees(i.total)}`)
        : []),
      `${text("Bill total", "బిల్లు మొత్తం")}: ${rupees(b.grandTotal)}`,
    ].filter(Boolean).join("\n")
  )

  const summary = [
    bill.bills.length > 1 && `${text("Total amount", "మొత్తం")}: ${rupees(overallAmount)}`,
    advanceAmount > 0 && `${text("Advance (already taken off)", "అడ్వాన్స్ (ఇప్పటికే తీసివేయబడింది)")}: ${rupees(advanceAmount)}`,
    paid > 0 && `${text("Paid", "చెల్లించినది")}: ${rupees(paid)}`,
    amountDue === 0
      ? `*${text("Payment completed", "చెల్లింపు పూర్తయింది")}*`
      : `*${text("Balance", "బ్యాలెన్స్")}: ${rupees(amountDue)}*`,
  ].filter(Boolean).join("\n")

  return [`*${businessName()}*\n${text("Purchase bill", "కొనుగోలు బిల్లు")}`, ...bills, summary].join("\n\n")
}

/** The bill as a WhatsApp message. A very long bill leaves out the item lines. */
export const billMessage = (bill: PDFDocumentData, lang: "en" | "te") => {
  const full = writeMessage(bill, lang, true)
  return encodeURIComponent(full).length <= LONGEST_LINK ? full : writeMessage(bill, lang, false)
}

/**
 * Opens the chat of an Indian mobile number with the message typed in. The link carries text only:
 * WhatsApp has no link that also attaches a file.
 */
export const whatsAppLink = (tenDigits: string, message: string) =>
  `https://wa.me/91${tenDigits}?text=${encodeURIComponent(message)}`

/** Opens the phone's share list. Returns false where files cannot be shared. */
export const sharePdf = async (pdf: Blob, filename: string): Promise<boolean> => {
  const file = new File([pdf], filename, { type: "application/pdf" })
  if (!navigator.canShare?.({ files: [file] })) return false
  try {
    await navigator.share({ files: [file] })
    return true
  } catch (err) {
    if ((err as Error).name === "AbortError") return true // They closed the list.
    console.error("Sharing the PDF failed:", err)
    return false
  }
}
