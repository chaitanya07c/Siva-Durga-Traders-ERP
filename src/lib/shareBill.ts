import { toast } from "sonner"
import type { Shop } from "@/types/database"
import { generateProfessionalPDF, type PDFDocumentData } from "./pdfTemplate"
import { mobileDigits } from "./phonePeNumber"
import { isPhone } from "./upi"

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

/**
 * Opens the device's share list with the PDF in it. The list cannot be told which person to send to.
 * "needs tap": the browser opens it only shortly after a tap, and the PDF took too long.
 */
const openShareList = async (pdf: Blob, filename: string): Promise<"done" | "needs tap" | "failed"> => {
  const file = new File([pdf], filename, { type: "application/pdf" })
  if (!navigator.canShare?.({ files: [file] })) return "failed"
  try {
    await navigator.share({ files: [file] })
    return "done"
  } catch (err) {
    const { name } = err as Error
    if (name === "AbortError") return "done" // They closed the list.
    if (name === "NotAllowedError") return "needs tap"
    console.error("Sharing the PDF failed:", err)
    return "failed"
  }
}

const NUMBER_COPIED = "whatsapp-number-copied"

/** Opens the share list, or saves the PDF where that does not work. */
export const sharePdf = async (pdf: Blob, filename: string, lang: "en" | "te") => {
  const text = (en: string, te: string) => (lang === "te" ? te : en)
  const result = await openShareList(pdf, filename)
  if (result === "needs tap") {
    toast.dismiss(NUMBER_COPIED) // It would cover the button.
    toast.info(text("The PDF is ready.", "PDF సిద్ధంగా ఉంది."), {
      duration: 30_000,
      action: { label: text("Share", "షేర్"), onClick: () => void sharePdf(pdf, filename, lang) },
    })
  } else if (result === "failed") {
    savePdf(pdf, filename)
    toast.info(text("The PDF was downloaded. Attach it in WhatsApp.", "PDF డౌన్‌లోడ్ అయింది. దాన్ని వాట్సాప్‌లో జత చేయండి."))
  }
}

export type BillToSend = {
  shop: Shop | undefined
  /** Reads the bill. Gives nothing when it could not be read. */
  load: () => Promise<PDFDocumentData | undefined>
}

/** Phones go straight to their share list. Other devices get the WhatsAppBill window. */
export const usesShareList = () =>
  isPhone() && !!navigator.canShare?.({ files: [new File([""], "bill.pdf", { type: "application/pdf" })] })

let preparing = false

/** Makes the bill's PDF and opens the phone's share list, with the shop's number copied for WhatsApp's search. */
export const shareBillOnPhone = async ({ shop, load }: BillToSend, lang: "en" | "te") => {
  if (preparing) return // A second tap while the first is being prepared.
  preparing = true
  const text = (en: string, te: string) => (lang === "te" ? te : en)
  try {
    const number = mobileDigits(shop?.whatsapp) ?? mobileDigits(shop?.mobile)
    if (number) {
      // Not waited for, so the share list still opens from this tap.
      navigator.clipboard?.writeText(number).then(
        () => toast.success(text(`${number} copied. Paste it in WhatsApp's search to find the shop.`, `${number} కాపీ అయింది. షాపును కనుగొనడానికి వాట్సాప్ సెర్చ్‌లో పేస్ట్ చేయండి.`), { id: NUMBER_COPIED, duration: 15_000 }),
        err => console.warn("The shop's number was not copied:", err)
      )
    }
    const bill = await load()
    const pdf = bill && await generateProfessionalPDF(bill, "blob")
    if (!pdf) {
      toast.error(text("The PDF could not be made. Please try again.", "PDF తయారు కాలేదు. మళ్లీ ప్రయత్నించండి."))
      return
    }
    await sharePdf(pdf, billFilename(bill), lang)
  } finally {
    preparing = false
  }
}
