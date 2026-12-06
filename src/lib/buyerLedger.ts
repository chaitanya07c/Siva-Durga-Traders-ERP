import { supabase } from "@/lib/supabase"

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
  let query = supabase
    .from("buyer_advance_transactions")
    .select("*")
    .order("transaction_date", { ascending: false })
    .order("created_at", { ascending: false })

  if (buyerName && buyerName.trim()) {
    query = query.eq("buyer_name", buyerName.trim())
  }

  const { data, error } = await query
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

export const getSaleAppliedAdvanceNet = async (saleId: string): Promise<number> => {
  const { data, error } = await supabase
    .from("buyer_advance_transactions")
    .select("transaction_type, amount")
    .eq("sale_id", saleId)

  if (error) {
    if (isMissingLedgerTableError(error)) return 0
    throw error
  }

  let net = 0
  for (const row of data || []) {
    const amt = Number(row.amount || 0)
    if (row.transaction_type === "applied") net += amt
    else if (row.transaction_type === "reversal") net -= amt
  }
  return Math.max(0, Number(net.toFixed(2)))
}

export const fetchBuyerOldBalances = async (
  buyerName?: string
): Promise<{ data: BuyerOldBalance[]; tableMissing: boolean }> => {
  let query = supabase
    .from("buyer_old_balances")
    .select("*")
    .order("entry_date", { ascending: false })
    .order("created_at", { ascending: false })

  if (buyerName && buyerName.trim()) {
    query = query.eq("buyer_name", buyerName.trim())
  }

  const { data, error } = await query
  if (error) {
    if (isMissingLedgerTableError(error)) {
      return { data: [], tableMissing: true }
    }
    throw error
  }
  return { data: (data || []) as BuyerOldBalance[], tableMissing: false }
}
