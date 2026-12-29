import { isIPhoneOrIPad } from "./installApp"
import { isPhone } from "./upi"

/**
 * WhatsApp Bills is a small Android app (android/whatsapp-bills). It does the one thing a website
 * cannot: open a chosen person's WhatsApp chat with a PDF ready to send.
 */
export const BILL_APP_FILE = "/whatsapp-bills.apk"

const KEY = "whatsapp_bills_app"

/** Android passes at most about 1 MB between apps, and a letter takes 2 bytes. */
const LONGEST_LINK = 350_000

export const canUseBillApp = () => isPhone() && !isIPhoneOrIPad() && "CompressionStream" in window

/** Turned on by hand in Settings, because a website cannot see which apps are installed. */
export const isBillAppOn = () => canUseBillApp() && localStorage.getItem(KEY) === "on"

export const turnBillApp = (on: boolean) => {
  if (on) localStorage.setItem(KEY, "on")
  else localStorage.removeItem(KEY)
}

const pack = async (pdf: Blob) => {
  const zipped = await new Response(pdf.stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer()
  const bytes = new Uint8Array(zipped)
  let binary = ""
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

type BillForApp = { pdf: Blob; filename: string; number: string; shop: string }

/** The link that hands a bill to the app, or null when the bill is too large for one. */
export const billAppLink = async ({ pdf, filename, number, shop }: BillForApp) => {
  const extras = { number, shop, file: filename, pdf: await pack(pdf) }
  const fields = Object.entries(extras).map(([name, value]) => `S.${name}=${encodeURIComponent(value)};`).join("")
  const link = `intent://send#Intent;scheme=erp-whatsapp-bill;${fields}end`
  return link.length <= LONGEST_LINK ? link : null
}

/** Opens the link. Gives false when this page is still in front after a moment, so no app took it. */
export const openBillApp = async (link: string) => {
  let left = false
  const onChange = () => { if (document.visibilityState === "hidden") left = true }
  document.addEventListener("visibilitychange", onChange)
  window.location.href = link
  await new Promise(resolve => setTimeout(resolve, 2000))
  document.removeEventListener("visibilitychange", onChange)
  return left
}
