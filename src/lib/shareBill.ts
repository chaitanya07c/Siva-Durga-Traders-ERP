import type { PDFDocumentData } from "./pdfTemplate"

/** "Durga Bar - Bill 101.pdf", so the right file is easy to find when attaching it. */
export const billFilename = (bill: PDFDocumentData) => {
  const numbers = bill.bills.flatMap(b => b.metadataRight[0]?.match(/^Bill No: #(\d+)/)?.[1] ?? [])
  const shop = bill.filename.replace(/\.pdf$/, "").replace(/[\\/:*?"<>|]/g, " ").trim()
  if (!numbers.length) return `${shop}.pdf`
  return `${shop} - ${numbers.length > 1 ? "Bills" : "Bill"} ${numbers.join(", ")}.pdf`
}

/**
 * Opens the chat of an Indian mobile number, with nothing typed in.
 * WhatsApp has no link that also attaches a file.
 */
export const whatsAppLink = (tenDigits: string) => `https://wa.me/91${tenDigits}`

/** Saves the PDF in the device's downloads. */
export const savePdf = (pdf: Blob, filename: string) => {
  const link = document.createElement("a")
  link.href = URL.createObjectURL(pdf)
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}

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
