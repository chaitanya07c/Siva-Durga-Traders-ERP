import type jsPDF from "jspdf"
import logoMark from "@/assets/logo-mark.png?inline"

const LOGO_X = 15
const LOGO_Y = 12
const LOGO_HEIGHT = 19
const LOGO_WIDTH = LOGO_HEIGHT * (236 / 480) // keeps the logo-mark.png proportions

/** Left edge (mm) of the business name and address, clear of the logo. */
export const PDF_HEADER_TEXT_X = 28

/** Draws the business logo at the left of a PDF page header (above the line at y = 33). */
export const drawPdfLogo = (doc: jsPDF) => {
  doc.addImage(logoMark, "PNG", LOGO_X, LOGO_Y, LOGO_WIDTH, LOGO_HEIGHT, "siva-durga-logo", "FAST")
}
