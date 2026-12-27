import type { jsPDF } from "jspdf"
import { isAndroid, isInstalledApp, isIPhoneOrIPad } from "./installApp"

/**
 * Opens a PDF for printing. A browser shows it in a new tab. The installed app
 * on a phone has no tabs, so an iPhone gets its share list, which has Print,
 * and an Android phone gets the file to open.
 */
export const openPdfToPrint = async (doc: jsPDF, filename: string) => {
  const onIPhone = isIPhoneOrIPad()
  if (!isInstalledApp() || !(onIPhone || isAndroid())) {
    doc.autoPrint()
    window.open(doc.output("bloburl"), "_blank")
    return
  }

  if (onIPhone) {
    const file = new File([doc.output("blob")], filename, { type: "application/pdf" })
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] })
        return
      } catch (err) {
        if ((err as Error).name === "AbortError") return // They closed the list.
      }
    }
  }
  doc.save(filename)
}
