import type jsPDF from "jspdf"
import logoMark from "@/assets/logo-mark.png?inline"
import { businessContact, businessName } from "@/lib/business"

const LOGO_X = 15
const LOGO_Y = 12
const LOGO_HEIGHT = 19
const LOGO_WIDTH = LOGO_HEIGHT * (236 / 480) // keeps the logo-mark.png proportions

/** Left edge (mm) of the business name and address, clear of the logo. */
const TEXT_X = 28

type Header = { address: string; nameSize: number; contactSize: number; title: string; titleSize: number; titleRight: number }

/**
 * Draws the top of a PDF page (above the line at y = 33): the bottle, the business
 * name, address and phone, and the document title at the right.
 */
export const drawPdfHeader = (doc: jsPDF, { address, nameSize, contactSize, title, titleSize, titleRight }: Header) => {
  doc.addImage(logoMark, "PNG", LOGO_X, LOGO_Y, LOGO_WIDTH, LOGO_HEIGHT, "business-logo", "FAST")

  doc.setFont("helvetica", "bold")
  doc.setFontSize(titleSize)
  const room = titleRight - doc.getTextWidth(title) - 4 - TEXT_X
  doc.setTextColor(30, 60, 150)
  doc.text(title, titleRight, 20, { align: "right" })

  const name = businessName().toUpperCase()
  doc.setFontSize(nameSize)
  // A long name is made smaller so that it does not run into the title.
  doc.setFontSize(Math.min(nameSize, nameSize * (room / doc.getTextWidth(name))))
  doc.setTextColor(30, 60, 90)
  doc.text(name, TEXT_X, 20)

  doc.setFontSize(8.5)
  doc.setTextColor(100, 110, 120)
  if (address) doc.text(doc.splitTextToSize(address, titleRight - 60 - TEXT_X)[0], TEXT_X, 25)

  doc.setFontSize(contactSize)
  doc.setFont("helvetica", "normal")
  doc.setTextColor(60, 70, 80)
  const contact = businessContact()
  if (contact) doc.text(contact, TEXT_X, 30)
}
