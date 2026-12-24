import { supabase } from "@/lib/supabase"
import { fetchAllRows } from "@/lib/fetchAllRows"

export type AdvanceTransactionType = "received" | "applied" | "reversal" | "refund"

export type BuyerAdvanceTransaction = {
  id: string
  buyer_name: string
  transaction_type: AdvanceTransactionType
  amount: number
  transaction_date: string
  sale_id?: string | null
  invoice_number?: string | null
  remarks?: string | null
  created_at: string
}

export type OldBalanceHistoryEntry = {
  id: string
  date: string
  action: "Added" | "Edited" | "Payment"
  amount: number
  remaining: number
  remarks?: string | null
}

export type BuyerOldBalance = {
  id: string
  buyer_name: string
  original_amount: number
  paid_amount: number
  remaining_amount: number
  status: "Pending" | "Partial Payment" | "Completed"
  entry_date: string
  remarks?: string | null
  history: OldBalanceHistoryEntry[]
  created_at: string
  updated_at: string
}

export const isMissingLedgerTableError = (err: any): boolean => {
  const msg = String(err?.message || "").toLowerCase()
  const code = String(err?.code || "")
  return (
    code === "PGRST205" ||
    code === "42P01" ||
    msg.includes("schema cache") ||
    msg.includes("does not exist")
  )
}

export const computeAvailableAdvance = (transactions: BuyerAdvanceTransaction[]): number => {
  let balance = 0
  for (const tx of transactions) {
    const amt = Number(tx.amount || 0)
    if (tx.transaction_type === "received" || tx.transaction_type === "reversal") {
      balance += amt
    } else if (tx.transaction_type === "applied" || tx.transaction_type === "refund") {
      balance -= amt
    }
  }
  return Math.max(0, Number(balance.toFixed(2)))
}

export const fetchBuyerAdvanceTransactions = async (
  buyerName?: string
): Promise<{ data: BuyerAdvanceTransaction[]; tableMissing: boolean }> => {
  const { data, error } = await fetchAllRows((from, to) => {
    const query = supabase
      .from("buyer_advance_transactions")
      .select("*", { count: "exact" })
      .order("transaction_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to)
    return buyerName && buyerName.trim() ? query.eq("buyer_name", buyerName.trim()) : query
  })
  if (error) {
    if (isMissingLedgerTableError(error)) {
      return { data: [], tableMissing: true }
    }
    throw error
  }
  return { data: (data || []) as BuyerAdvanceTransaction[], tableMissing: false }
}

export const recordAdvanceTransaction = async (payload: {
  buyer_name: string
  transaction_type: AdvanceTransactionType
  amount: number
  transaction_date: string
  sale_id?: string | null
  invoice_number?: string | null
  remarks?: string | null
}): Promise<BuyerAdvanceTransaction> => {
  const { data, error } = await supabase
    .from("buyer_advance_transactions")
    .insert([
      {
        buyer_name: payload.buyer_name.trim(),
        transaction_type: payload.transaction_type,
        amount: Number(Number(payload.amount).toFixed(2)),
        transaction_date: payload.transaction_date,
        sale_id: payload.sale_id || null,
        invoice_number: payload.invoice_number || null,
        remarks: payload.remarks || null,
      },
    ])
    .select()
    .single()

  if (error) throw error
  return data as BuyerAdvanceTransaction
}

/** Remark that marks a saved advance used in Receive Payment. It is part of payment_history, not of the invoice's advance. */
export const APPLIED_IN_PAYMENT_REMARK = "Advance applied in Sales Payments"

export type AppliedAdvance = Pick<BuyerAdvanceTransaction, "id" | "transaction_type" | "amount"> & { usedInPayment: boolean }

export const fetchSaleAppliedAdvances = async (saleId: string): Promise<AppliedAdvance[]> => {
  const { data, error } = await supabase
    .from("buyer_advance_transactions")
    .select("id, transaction_type, amount, remarks")
    .eq("sale_id", saleId)

  if (error) {
    if (isMissingLedgerTableError(error)) return []
    throw error
  }
  return (data || []).map(({ remarks, ...tx }) => ({ ...tx, usedInPayment: remarks === APPLIED_IN_PAYMENT_REMARK }))
}

export const netAppliedAdvance = (applied: AppliedAdvance[]): number => {
  let net = 0
  for (const tx of applied) {
    if (tx.transaction_type === "applied") net += Number(tx.amount || 0)
    else if (tx.transaction_type === "reversal") net -= Number(tx.amount || 0)
  }
  return Math.max(0, Number(net.toFixed(2)))
}

/** Saved advance that is included in the invoice's own advance */
export const getSaleAppliedAdvanceNet = async (saleId: string): Promise<number> =>
  netAppliedAdvance((await fetchSaleAppliedAdvances(saleId)).filter(tx => !tx.usedInPayment))

export const fetchBuyerOldBalances = async (
  buyerName?: string
): Promise<{ data: BuyerOldBalance[]; tableMissing: boolean }> => {
  const { data, error } = await fetchAllRows((from, to) => {
    const query = supabase
      .from("buyer_old_balances")
      .select("*", { count: "exact" })
      .order("entry_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to)
    return buyerName && buyerName.trim() ? query.eq("buyer_name", buyerName.trim()) : query
  })
  if (error) {
    if (isMissingLedgerTableError(error)) {
      return { data: [], tableMissing: true }
    }
    throw error
  }
  return { data: (data || []) as BuyerOldBalance[], tableMissing: false }
}

const money = (value: number) => Number(value.toFixed(2))

/**
 * What a buyer has paid towards a group of pending invoices.
 * partial_payment is a running total that already includes the advance, so it
 * is used only for invoices that have no payment history.
 */
export const totalReceivedOnBills = (advance: number, historyPaid: number, partialPayment?: number | null): number =>
  money(historyPaid > 0 ? advance + historyPaid : Math.max(advance, Number(partialPayment || 0)))

export type BuyerPaymentSplit = {
  /** Parts used for the pending invoices */
  advanceToBills: number
  appliedToBills: number
  paymentToBills: number
  /** Still due on the invoices after this payment */
  billsDue: number
  oldBalancePaid: number
  newAdvance: number
}

/**
 * Shares out money received from a buyer: pending invoices first, then the old
 * balance, and only what is left over becomes an advance. A saved advance that
 * is applied can only be used for invoices.
 */
export const splitBuyerPayment = (input: {
  billsDue: number
  oldBalance: number
  advanceTyped: number
  advanceApplied: number
  payment: number
  /** Complete Payment: treat the invoices as fully paid even if less was typed */
  payBillsInFull?: boolean
}): BuyerPaymentSplit => {
  const advanceToBills = money(Math.min(input.advanceTyped, input.billsDue))
  const appliedToBills = money(Math.min(input.advanceApplied, input.billsDue - advanceToBills))
  const billsLeft = money(input.billsDue - advanceToBills - appliedToBills)
  const payment = input.payBillsInFull ? Math.max(input.payment, billsLeft) : input.payment
  const paymentToBills = money(Math.min(payment, billsLeft))
  const extra = money(input.advanceTyped - advanceToBills + payment - paymentToBills)
  const oldBalancePaid = money(Math.min(extra, input.oldBalance))
  return {
    advanceToBills,
    appliedToBills,
    paymentToBills,
    billsDue: money(billsLeft - paymentToBills),
    oldBalancePaid,
    newAdvance: money(extra - oldBalancePaid),
  }
}

/** Divides an advance over invoices, oldest first, so that each rupee is stored once. */
export const spreadOverBills = <T extends { total_amount: number | string }>(amount: number, bills: T[]) => {
  let left = amount
  return bills.map(bill => {
    const part = money(Math.min(left, Number(bill.total_amount || 0)))
    left = money(left - part)
    return { bill, part }
  })
}

/** Takes a payment off a buyer's old balances, oldest first. Adds one undo step for each change. */
export const payOldBalances = async (
  balances: BuyerOldBalance[],
  amount: number,
  date: string,
  remarks: string,
  undo: UndoStep[]
): Promise<void> => {
  let left = amount
  const oldestFirst = [...balances].sort(
    (a, b) => a.entry_date.localeCompare(b.entry_date) || a.created_at.localeCompare(b.created_at)
  )
  for (const ob of oldestFirst) {
    const part = money(Math.min(left, Number(ob.remaining_amount || 0)))
    if (part <= 0) continue
    left = money(left - part)
    const remaining = money(Number(ob.remaining_amount) - part)
    const history: OldBalanceHistoryEntry[] = Array.isArray(ob.history) ? ob.history : []
    undo.push(() =>
      supabase
        .from("buyer_old_balances")
        .update({
          paid_amount: ob.paid_amount,
          remaining_amount: ob.remaining_amount,
          status: ob.status,
          history: ob.history,
          updated_at: ob.updated_at,
        })
        .eq("id", ob.id)
    )
    const { error } = await supabase
      .from("buyer_old_balances")
      .update({
        paid_amount: money(Number(ob.paid_amount || 0) + part),
        remaining_amount: remaining,
        status: remaining === 0 ? "Completed" : "Partial Payment",
        history: [...history, { id: crypto.randomUUID(), date, action: "Payment", amount: part, remaining, remarks }],
        updated_at: new Date().toISOString(),
      })
      .eq("id", ob.id)
    if (error) throw error
  }
}

export type UndoStep = () => PromiseLike<{ error: unknown }>

/** Puts everything back, newest change first. Returns false if a step could not be undone. */
export const runUndo = async (steps: UndoStep[]): Promise<boolean> => {
  let ok = true
  for (const step of [...steps].reverse()) {
    try {
      const { error } = await step()
      if (error) ok = false
    } catch {
      ok = false
    }
  }
  return ok
}
