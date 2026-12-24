import { supabase } from "@/lib/supabase"
import { runUndo, type UndoStep } from "@/lib/buyerLedger"
import {
  getBuyerBillFormatPreference,
  hasBuyerBillFormatPreference,
  setBuyerBillFormatPreference,
} from "@/lib/salesPdfUtils"

/** Records are linked to a buyer by name, so a new name must be written to all of them. */
const TABLES_WITH_BUYER_NAME = ["sales", "buyer_advance_transactions", "buyer_old_balances"] as const

const CHUNK = 100

export const buyerNameHasRecords = async (name: string): Promise<boolean> => {
  const results = await Promise.all(
    TABLES_WITH_BUYER_NAME.map(table =>
      supabase.from(table).select("id", { count: "exact", head: true }).eq("buyer_name", name)
    )
  )
  const failed = results.find(r => r.error)
  if (failed) throw failed.error
  return results.some(r => (r.count || 0) > 0)
}

/** Saves a buyer. If the name changed, their invoices, advances and old balances move to the new name. */
export const updateBuyer = async (
  id: string,
  oldName: string,
  payload: { name: string; name_te: string | null; mobile: string | null }
): Promise<{ undone: boolean; error: unknown } | null> => {
  const undo: UndoStep[] = []
  try {
    const { data: before, error: readError } = await supabase
      .from("buyers").select("name, name_te, mobile").eq("id", id).single()
    if (readError) throw readError

    const { error } = await supabase.from("buyers").update(payload).eq("id", id)
    if (error) throw error
    undo.push(() => supabase.from("buyers").update(before).eq("id", id))
    if (payload.name === oldName) return null

    for (const table of TABLES_WITH_BUYER_NAME) {
      const { data: moved, error: moveError } = await supabase
        .from(table).update({ buyer_name: payload.name }).eq("buyer_name", oldName).select("id")
      if (moveError) throw moveError
      for (let i = 0; i < moved.length; i += CHUNK) {
        const ids = moved.slice(i, i + CHUNK).map(row => row.id)
        undo.push(() => supabase.from(table).update({ buyer_name: oldName }).in("id", ids))
      }
    }

    // Deleted invoices waiting in the Recycle Bin must come back under the new name too
    const { data: binned, error: binError } = await supabase
      .from("recycle_bin").select("id, data").eq("data->sale->>buyer_name", oldName)
    if (binError) throw binError
    for (const { id: binId, data } of binned) {
      const { error: binUpdateError } = await supabase
        .from("recycle_bin")
        .update({ data: { ...data, sale: { ...data.sale, buyer_name: payload.name } } })
        .eq("id", binId)
      if (binUpdateError) throw binUpdateError
      undo.push(() => supabase.from("recycle_bin").update({ data }).eq("id", binId))
    }

    if (hasBuyerBillFormatPreference(oldName)) {
      setBuyerBillFormatPreference(payload.name, getBuyerBillFormatPreference(oldName))
    }
    return null
  } catch (error) {
    return { undone: await runUndo(undo), error }
  }
}
