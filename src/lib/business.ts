/** The business whose records are open now. Set by AuthGate before any page is drawn. */
export type Business = {
  id: string
  name: string
  name_key: string
  owner_name: string
  /** Name printed on bills, when it differs from owner_name. */
  bill_contact: string | null
  phone: string
  address: string
  address_te: string | null
  has_akividu_shops: boolean
  is_paused: boolean
  last_sign_in: string | null
}

let current: Business | null = null

export const setBusiness = (business: Business | null) => {
  current = business
}

export const getBusiness = () => current

export const businessName = () => current?.name ?? ""

/** Siva Durga Traders was here first and has its own drawn logo and starting buyers. */
export const isSivaDurga = (business = current) => business?.name_key === "sivadurgatraders"

export const businessAddress = (lang: "en" | "te") =>
  (lang === "te" && current?.address_te) || current?.address || ""

/** The line under the address on bills. */
export const businessContact = () =>
  [current?.bill_contact || current?.owner_name, current?.phone && `Ph.No: ${current.phone}`].filter(Boolean).join(" | ")

/** Shop groups shown as tabs. "Akividu Wine" is only for the business that has such shops. */
export const shopTypes = () =>
  ["Wine", "Akividu Wine", "Iron", "Local Shop"].filter(type => type !== "Akividu Wine" || current?.has_akividu_shops)

/** "Siva Durga Traders" is written as SIVA DURGA with TRADERS under it. */
export const splitName = (name: string): [string, string] => {
  const words = name.trim().toUpperCase().split(/\s+/)
  return words.length > 1 ? [words.slice(0, -1).join(" "), words[words.length - 1]] : [words[0], ""]
}
