import { supabase } from "@/lib/supabase"
import { NOT_DELETED_SHOP } from "@/lib/shops"
import { normalizeText, scoreMatch } from "@/lib/searchMatch"
import { formatDate, formatVehicleNumber } from "@/lib/utils"
import type { Buyer, Employee, Shop } from "@/types/database"

type Lang = "en" | "te"
export type SearchKind = "shop" | "buyer" | "worker" | "purchase" | "sale"

export type SearchResult = {
  kind: SearchKind
  id: string
  title: string
  detail: string
  /** Page to open. Buyers are resolved on click, see resolveSearchPath. */
  path: string
  buyerName?: string
}

type ShopRow = Pick<Shop, "id" | "name" | "name_te" | "type" | "landmark" | "landmark_te" | "contact_person" | "contact_person_te" | "mobile" | "whatsapp">
type BuyerRow = Pick<Buyer, "id" | "name" | "name_te" | "mobile">
type WorkerRow = Pick<Employee, "id" | "name" | "name_te" | "mobile" | "role">

export type SearchDirectory = { shops: ShopRow[]; buyers: BuyerRow[]; workers: WorkerRow[] }

export const MAX_BILLS = 5

const pageLink = (page: string, params: Record<string, string>) =>
  `${page}?${new URLSearchParams(params)}`

const pick = (lang: Lang, en: string | null | undefined, te: string | null | undefined) =>
  (lang === "te" && te) || en || ""

const joinDetail = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" · ")

const formatAmount = (value: number) => `₹${new Intl.NumberFormat("en-IN").format(value)}`

/** Loads the shops, buyers and workers that names are matched against. Read-only. */
export async function loadSearchDirectory(): Promise<SearchDirectory> {
  const [shops, buyers, workers] = await Promise.all([
    supabase.from("shops").select("id, name, name_te, type, landmark, landmark_te, contact_person, contact_person_te, mobile, whatsapp").or(NOT_DELETED_SHOP).order("name"),
    supabase.from("buyers").select("id, name, name_te, mobile").order("name"),
    supabase.from("employees").select("id, name, name_te, mobile, role").order("name"),
  ])
  const error = shops.error || buyers.error || workers.error
  if (error) throw error
  return { shops: shops.data ?? [], buyers: buyers.data ?? [], workers: workers.data ?? [] }
}

export function searchDirectory(directory: SearchDirectory, query: string, lang: Lang): SearchResult[] {
  const rank = <T,>(rows: T[], fields: (row: T) => (string | null | undefined)[], toResult: (row: T) => SearchResult) =>
    rows
      .map(row => ({ row, score: scoreMatch(query, fields(row)) }))
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score)
      .map(({ row }) => toResult(row))

  return [
    ...rank(
      directory.shops,
      s => [s.name, s.name_te, s.contact_person, s.contact_person_te, s.landmark, s.landmark_te, s.mobile, s.whatsapp],
      s => ({
        kind: "shop",
        id: s.id,
        title: pick(lang, s.name, s.name_te),
        detail: joinDetail(pick(lang, s.landmark, s.landmark_te), pick(lang, s.contact_person, s.contact_person_te), s.mobile),
        path: pageLink("/shops", { q: s.name, type: s.type }),
      })
    ),
    ...rank(
      directory.buyers,
      b => [b.name, b.name_te, b.mobile],
      b => ({
        kind: "buyer",
        id: b.id,
        title: pick(lang, b.name, b.name_te),
        detail: b.mobile || "",
        path: pageLink("/sales-payments", { q: b.name }),
        buyerName: b.name,
      })
    ),
    ...rank(
      directory.workers,
      w => [w.name, w.name_te, w.mobile],
      w => ({
        kind: "worker",
        id: w.id,
        title: pick(lang, w.name, w.name_te),
        detail: joinDetail(w.role, w.mobile),
        path: pageLink("/workers", { q: w.name }),
      })
    ),
  ]
}

const BILL_WORDS = /(^|\s)(bill|bills|invoice|inv|number|no|బిల్లు|బిల్|ఇన్వాయిస్|నంబర్|నెంబర్)(?=\s|$)/g

const tabFor = (status: string | null) => (status === "Completed" ? "Completed" : "Pending")

/** Finds bills by purchase bill number, sales invoice number, vehicle or driver. Read-only. */
export async function searchBills(query: string, lang: Lang): Promise<SearchResult[]> {
  // normalizeText leaves only letters, digits and spaces, so the text is safe inside a filter.
  const text = normalizeText(query).replace(BILL_WORDS, " ").replace(/\s+/g, " ").trim()
  const billNumber = /^\d{1,9}$/.test(text) ? Number(text) : null

  const loadPurchases = async (): Promise<SearchResult[]> => {
    if (billNumber === null) return []
    const { data, error } = await supabase
      .from("purchases")
      .select("id, bill_number, date, grand_total, payment_status, shops(name, name_te, type)")
      .eq("bill_number", billNumber)
      .limit(MAX_BILLS)
    if (error) throw error
    return (data ?? []).map(p => {
      const shop = p.shops as unknown as Pick<Shop, "name" | "name_te" | "type"> | null
      return {
        kind: "purchase" as const,
        id: p.id,
        title: joinDetail(`#${p.bill_number}`, pick(lang, shop?.name, shop?.name_te)),
        detail: joinDetail(formatDate(p.date), formatAmount(p.grand_total)),
        path: pageLink("/payments", { q: shop?.name ?? "", type: shop?.type ?? "Wine", tab: tabFor(p.payment_status) }),
      }
    })
  }

  const loadSales = async (): Promise<SearchResult[]> => {
    if (text.length < 3) return []
    const filters = [
      `invoice_number.ilike."%${text.replace(/ /g, "%")}%"`,
      `driver_name.ilike."%${text}%"`,
    ]
    // Vehicle numbers are stored as "AP 27 TX 3987" but may be typed without spaces.
    if (/^[a-z0-9 ]*\d[a-z0-9 ]*$/.test(text)) {
      filters.push(`vehicle_number.ilike."%${formatVehicleNumber(text)}%"`)
    }
    const { data, error } = await supabase
      .from("sales")
      .select("id, date, buyer_name, invoice_number, vehicle_number, driver_name, total_amount, payment_status")
      .or(filters.join(","))
      .order("date", { ascending: false })
      .limit(MAX_BILLS)
    if (error) throw error
    return (data ?? []).map(s => ({
      kind: "sale" as const,
      id: s.id,
      title: joinDetail(s.invoice_number, s.buyer_name),
      detail: joinDetail(formatDate(s.date), formatAmount(s.total_amount), s.vehicle_number, s.driver_name),
      path: pageLink("/sales-payments", { q: s.buyer_name ?? "", tab: tabFor(s.payment_status) }),
    }))
  }

  return (await Promise.all([loadPurchases(), loadSales()])).flat()
}

/** Opens a buyer on Completed when they have bills and none of them are pending. */
export async function resolveSearchPath(result: SearchResult): Promise<string> {
  if (!result.buyerName) return result.path
  const billsOf = () => supabase.from("sales").select("id").eq("buyer_name", result.buyerName!).limit(1)
  const [open, completed] = await Promise.all([
    billsOf().neq("payment_status", "Completed"),
    billsOf().eq("payment_status", "Completed"),
  ])
  const tab = !open.data?.length && completed.data?.length ? "Completed" : "Pending"
  return pageLink("/sales-payments", { q: result.buyerName, tab })
}
