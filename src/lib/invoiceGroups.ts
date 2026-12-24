import { supabase } from "@/lib/supabase"
import { fetchAllRows } from "@/lib/fetchAllRows"
import { totalReceivedOnBills } from "@/lib/buyerLedger"
import type { PaymentHistoryEntry, Sale } from "@/types/database"

/**
 * A buyer's pending invoices are paid as one group. Each payment is copied into
 * payment_history on every invoice it covers, so amounts must be worked out for
 * the whole group and never for one invoice on its own.
 */
export type GroupInvoice = Pick<
  Sale,
  "id" | "total_amount" | "advance" | "payment_status" | "partial_payment" | "payment_history"
>

const GROUP_COLUMNS = "id, total_amount, advance, payment_status, partial_payment, payment_history"

const money = (value: number) => Number(value.toFixed(2))
const entryKey = (h: PaymentHistoryEntry) => h.id || `${h.date}_${h.amount}`

/** Payments received, without the line that only repeats the invoice's advance */
export const paidEntries = (history: PaymentHistoryEntry[] | null | undefined): PaymentHistoryEntry[] =>
  (Array.isArray(history) ? history : []).filter(
    h => h && Number(h.amount) > 0 && h.date && h.remarks !== "Advance Payment"
  )

export const sumPaid = (entries: PaymentHistoryEntry[]): number =>
  money(entries.reduce((sum, h) => sum + Number(h.amount || 0), 0))

/** Total, payments and balance of invoices that are paid together */
export const groupFigures = (invoices: GroupInvoice[]) => {
  const payments = new Map<string, PaymentHistoryEntry>()
  invoices.forEach(i => paidEntries(i.payment_history).forEach(h => {
    if (!payments.has(entryKey(h))) payments.set(entryKey(h), h)
  }))
  const history = [...payments.values()].sort((a, b) => a.date.localeCompare(b.date))
  const total = money(invoices.reduce((sum, i) => sum + Number(i.total_amount || 0), 0))
  const advance = invoices.reduce((sum, i) => sum + Number(i.advance || 0), 0)
  const partial = Math.max(0, ...invoices.map(i => Number(i.partial_payment || 0)))
  const received = totalReceivedOnBills(advance, sumPaid(history), partial)
  return { total, received, due: Math.max(0, money(total - received)), history }
}

const fetchBuyerInvoices = async (buyerName: string): Promise<GroupInvoice[]> => {
  const { data, error } = await fetchAllRows((from, to) =>
    supabase.from("sales").select(GROUP_COLUMNS, { count: "exact" }).eq("buyer_name", buyerName).order("id").range(from, to)
  )
  if (error) throw error
  return data as GroupInvoice[]
}

export const fetchInvoicesById = async (ids: string[]): Promise<GroupInvoice[]> => {
  const { data, error } = await supabase.from("sales").select(GROUP_COLUMNS).in("id", ids)
  if (error) throw error
  return data as GroupInvoice[]
}

const setStatus = async (ids: string[], payment_status: string) => {
  if (ids.length === 0) return
  const { error } = await supabase.from("sales").update({ payment_status }).in("id", ids)
  if (error) throw error
}

/** Marks a buyer's pending invoices Completed once together they are fully paid. */
export const closePaidInvoices = async (buyerName: string): Promise<void> => {
  const pending = (await fetchBuyerInvoices(buyerName)).filter(i => i.payment_status !== "Completed")
  const { received, due } = groupFigures(pending)
  if (received > 0 && due === 0) await setStatus(pending.map(i => i.id), "Completed")
}

/** Other invoices of this buyer that were covered by the same payments */
export const findSharedInvoices = async (invoice: GroupInvoice, buyerName: string): Promise<GroupInvoice[]> => {
  const keys = new Set(paidEntries(invoice.payment_history).map(entryKey))
  if (keys.size === 0) return []
  return (await fetchBuyerInvoices(buyerName)).filter(
    i => i.id !== invoice.id && paidEntries(i.payment_history).some(h => keys.has(entryKey(h)))
  )
}

/**
 * Works out the status of an invoice after its amounts are edited. `reopen` lists
 * completed invoices that were paid together with it and are no longer covered.
 */
export const planInvoiceEdit = (
  before: GroupInvoice,
  after: GroupInvoice,
  shared: GroupInvoice[],
  buyerChanged: boolean
): { status: string; reopen: string[] } => {
  const amountsChanged =
    Number(before.total_amount) !== Number(after.total_amount) ||
    Number(before.advance || 0) !== Number(after.advance || 0) ||
    sumPaid(paidEntries(before.payment_history)) !== sumPaid(paidEntries(after.payment_history))
  if (before.payment_status === "Completed" && !amountsChanged) return { status: "Completed", reopen: [] }

  const { received, due } = groupFigures(buyerChanged ? [after] : [after, ...shared])
  // An unfinished group is closed by closePaidInvoices, which sees all its invoices
  const settled = due === 0 && received > 0
  if (settled && (before.payment_status === "Completed" || paidEntries(after.payment_history).length === 0)) {
    return { status: "Completed", reopen: [] }
  }
  return {
    status: received > 0 ? "Partial Payment" : "Pending",
    reopen: buyerChanged || settled ? [] : shared.filter(i => i.payment_status === "Completed").map(i => i.id),
  }
}

export const reopenInvoices = (ids: string[]) => setStatus(ids, "Partial Payment")

/**
 * Changes the total of the recorded payments. More money becomes a new entry;
 * less is taken off the latest entries. Returns null if only a used advance is
 * left to reduce, because that has to be corrected in Advance Payments.
 */
export const changePaidTotal = (
  history: PaymentHistoryEntry[],
  newTotal: number,
  date: string,
  balanceAfter: number
): { apply: (h: PaymentHistoryEntry[] | null | undefined) => PaymentHistoryEntry[] } | null => {
  const entries = paidEntries(history)
  let less = money(sumPaid(entries) - newTotal)
  const added = less < 0 ? [{ id: crypto.randomUUID(), date, amount: -less, remainingBalance: Math.max(0, balanceAfter) }] : []
  const amounts = new Map<string, number>()
  for (const h of [...entries].sort((a, b) => b.date.localeCompare(a.date))) {
    if (less <= 0) break
    if (h.remarks === "Advance Applied") continue
    const cut = money(Math.min(less, Number(h.amount)))
    amounts.set(entryKey(h), money(Number(h.amount) - cut))
    less = money(less - cut)
  }
  if (less > 0) return null
  return {
    apply: h => [
      ...(Array.isArray(h) ? h : [])
        .map(e => (amounts.has(entryKey(e)) ? { ...e, amount: amounts.get(entryKey(e))! } : e))
        .filter(e => Number(e.amount) > 0),
      ...added,
    ],
  }
}
