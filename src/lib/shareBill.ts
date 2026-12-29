import { toast } from "sonner"
import type { Shop } from "@/types/database"
import { billAppLink, isBillAppOn, openBillApp } from "./billApp"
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
const BILL_APP = "whatsapp-bills-app"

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

/** Phones send in one tap. Other devices get the WhatsAppBill window. */
export const sendsInOneTap = () =>
  isBillAppOn() ||
  (isPhone() && !!navigator.canShare?.({ files: [new File([""], "bill.pdf", { type: "application/pdf" })] }))

const copyNumber = (number: string, lang: "en" | "te") => {
  navigator.clipboard?.writeText(number).then(
    () => toast.success(
      lang === "te"
        ? `${number} కాపీ అయింది. షాపును కనుగొనడానికి వాట్సాప్ సెర్చ్‌లో పేస్ట్ చేయండి.`
        : `${number} copied. Paste it in WhatsApp's search to find the shop.`,
      { id: NUMBER_COPIED, duration: 15_000 }
    ),
    err => console.warn("The shop's number was not copied:", err)
  )
}

/** Hands the bill to the WhatsApp Bills app, and offers the share list for anyone else. */
const sendWithBillApp = async (link: string, pdf: Blob, filename: string, lang: "en" | "te") => {
  const text = (en: string, te: string) => (lang === "te" ? te : en)
  const opened = await openBillApp(link)
  const share = () => void sharePdf(pdf, filename, lang)
  if (opened) {
    toast.info(text("Send this bill to someone else?", "ఈ బిల్లును వేరేవారికి పంపాలా?"), {
      id: BILL_APP,
      duration: 10_000,
      action: { label: text("Share", "షేర్"), onClick: share },
    })
  } else {
    toast.info(text("WhatsApp Bills app did not open. Is it installed?", "WhatsApp Bills యాప్ తెరుచుకోలేదు. ఇన్‌స్టాల్ అయి ఉందా?"), {
      id: BILL_APP,
      duration: 30_000,
      action: { label: text("Share", "షేర్"), onClick: share },
    })
  }
}

let preparing = false

/**
 * Makes the bill's PDF and sends it from a phone: straight to the shop's chat with the WhatsApp Bills
 * app, or else through the share list, with the shop's number copied for WhatsApp's search.
 */
export const shareBillOnPhone = async ({ shop, load }: BillToSend, lang: "en" | "te") => {
  if (preparing) return // A second tap while the first is being prepared.
  preparing = true
  try {
    const number = mobileDigits(shop?.whatsapp) ?? mobileDigits(shop?.mobile)
    const withApp = !!number && isBillAppOn()
    // Not waited for, so the share list still opens from this tap.
    if (number && !withApp) copyNumber(number, lang)

    const bill = await load()
    const pdf = bill && await generateProfessionalPDF(bill, "blob")
    if (!pdf) {
      toast.error(lang === "te" ? "PDF తయారు కాలేదు. మళ్లీ ప్రయత్నించండి." : "The PDF could not be made. Please try again.")
      return
    }
    const filename = billFilename(bill)
    const link = withApp ? await billAppLink({ pdf, filename, number, shop: shop?.name ?? "" }) : null
    if (link) await sendWithBillApp(link, pdf, filename, lang)
    else await sharePdf(pdf, filename, lang)
  } finally {
    preparing = false
  }
}
