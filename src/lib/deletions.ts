import { supabase } from "@/lib/supabase"
import { addToRecycleBin } from "@/lib/recycleBin"
import {
  fetchSaleAppliedAdvances,
  netAppliedAdvance,
  recordAdvanceTransaction,
  runUndo,
  type UndoStep,
} from "@/lib/buyerLedger"
import { closePaidInvoices, findSharedInvoices } from "@/lib/invoiceGroups"
import { toLocalDateString } from "@/lib/utils"
import type { Material } from "@/types/database"

const CHUNK = 100

export class PartlySavedError extends Error {}

const rethrowAfterUndo = async (undo: UndoStep[], error: unknown): Promise<never> => {
  if (await runUndo(undo)) throw error
  throw new PartlySavedError()
}

/**
 * Moves a sales invoice to the Recycle Bin and gives back the saved advance used
 * on it. An advance used for several invoices together stays with the others.
 */
export const deleteSalesInvoice = async (saleId: string, displayBuyer?: string): Promise<{ returnedAdvance: number }> => {
  const undo: UndoStep[] = []
  try {
    const { data: sale, error: saleError } = await supabase.from("sales").select("*").eq("id", saleId).single()
    if (saleError) throw saleError
    const { data: saleItems, error: itemsError } = await supabase.from("sale_items").select("*").eq("sale_id", saleId)
    if (itemsError) throw itemsError

    const applied = await fetchSaleAppliedAdvances(saleId)
    const shared = await findSharedInvoices(sale, sale.buyer_name)
    const inPayment = applied.filter(tx => tx.usedInPayment)
    const movesToShared = shared.length > 0 && inPayment.length > 0
    const returnedFromPayment = movesToShared ? 0 : netAppliedAdvance(inPayment)
    const returnedAdvance = netAppliedAdvance(applied.filter(tx => !tx.usedInPayment)) + returnedFromPayment

    if (movesToShared) {
      const ids = inPayment.map(tx => tx.id)
      undo.push(() => supabase.from("buyer_advance_transactions").update({ sale_id: saleId }).in("id", ids))
      const { error } = await supabase.from("buyer_advance_transactions").update({ sale_id: shared[0].id }).in("id", ids)
      if (error) throw error
    }

    const buyer = displayBuyer || sale.buyer_name || "Buyer"
    const binId = crypto.randomUUID()
    undo.push(() => supabase.from("recycle_bin").delete().eq("id", binId))
    await addToRecycleBin({
      id: binId,
      type: "sale_bill",
      item_id: sale.id,
      title: `Invoice #${sale.invoice_number || "N/A"} - ${buyer}`,
      shop_name: buyer,
      bill_number: String(sale.invoice_number || ""),
      amount: Number(sale.total_amount || 0),
      data: { sale, sale_items: saleItems, returned_advance: returnedAdvance, returned_from_payment: returnedFromPayment },
      deleted_at: new Date().toISOString(),
    })

    if (returnedAdvance > 0) {
      const { id } = await recordAdvanceTransaction({
        buyer_name: sale.buyer_name,
        transaction_type: "reversal",
        amount: returnedAdvance,
        transaction_date: toLocalDateString(),
        sale_id: saleId,
        invoice_number: sale.invoice_number,
        remarks: "Advance returned, invoice deleted",
      })
      undo.push(() => supabase.from("buyer_advance_transactions").delete().eq("id", id))
    }

    // sale_items go with their invoice
    const { data: deleted, error } = await supabase.from("sales").delete().eq("id", saleId).select("id")
    if (error) throw error
    if (!deleted.length) throw new Error("Invoice could not be deleted")

    undo.length = 0
    await closePaidInvoices(sale.buyer_name)
    return { returnedAdvance }
  } catch (error) {
    return rethrowAfterUndo(undo, error)
  }
}

/**
 * Moves an item to the Recycle Bin. The database deletes bill lines that point to
 * the item, so they are detached first. They keep their own item name.
 */
export const deleteMaterial = async (id: string): Promise<void> => {
  const undo: UndoStep[] = []
  try {
    const { data: material, error: readError } = await supabase.from("materials").select("*").eq("id", id).single<Material>()
    if (readError) throw readError

    const { error: nameError } = await supabase
      .from("purchase_items").update({ item_name: material.name }).eq("material_id", id).is("item_name", null)
    if (nameError) throw nameError

    const detached: Record<"purchase_items" | "sale_items", string[]> = { purchase_items: [], sale_items: [] }
    for (const table of ["purchase_items", "sale_items"] as const) {
      const { data: lines, error } = await supabase
        .from(table).update({ material_id: null }).eq("material_id", id).select("id")
      if (error) throw error
      detached[table] = lines.map(line => line.id)
      for (let i = 0; i < lines.length; i += CHUNK) {
        const ids = detached[table].slice(i, i + CHUNK)
        undo.push(() => supabase.from(table).update({ material_id: id }).in("id", ids))
      }
    }

    // Never delete while a line still points here: the database would delete that line
    for (const table of ["purchase_items", "sale_items"] as const) {
      const { count, error } = await supabase
        .from(table).select("id", { count: "exact", head: true }).eq("material_id", id)
      if (error) throw error
      if (count) throw new Error("This item is still used in bills")
    }

    const binId = crypto.randomUUID()
    undo.push(() => supabase.from("recycle_bin").delete().eq("id", binId))
    await addToRecycleBin({
      id: binId,
      type: "material",
      item_id: material.id,
      title: `Item: ${material.name}`,
      amount: Number(material.default_cost || 0),
      data: { material, detached },
      deleted_at: new Date().toISOString(),
    })

    const { data: deleted, error } = await supabase.from("materials").delete().eq("id", id).select("id")
    if (error) throw error
    if (!deleted.length) throw new Error("Item could not be deleted")
  } catch (error) {
    await rethrowAfterUndo(undo, error)
  }
}
