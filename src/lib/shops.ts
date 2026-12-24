import { supabase } from "@/lib/supabase"
import { addToRecycleBin } from "@/lib/recycleBin"

/**
 * A deleted shop keeps its row and is only marked, because purchases and
 * completed_loadings are removed by the database together with their shop.
 */
export const DELETED_SHOP_STATUS = "Deleted"

/** Supabase `.or()` filter for lists where a shop is looked up or chosen. */
export const NOT_DELETED_SHOP = `status.is.null,status.neq.${DELETED_SHOP_STATUS}`

/** Hides a shop and puts it in the Recycle Bin. Its bills and loading records stay. */
export const deleteShop = async (id: string): Promise<void> => {
  const { data: shop, error: readError } = await supabase.from("shops").select("*").eq("id", id).single()
  if (readError) throw readError

  const binId = crypto.randomUUID()
  await addToRecycleBin({
    id: binId,
    type: "shop",
    item_id: shop.id,
    title: `Shop: ${shop.name}`,
    shop_name: shop.name,
    amount: 0,
    data: { shop },
    deleted_at: new Date().toISOString(),
  })

  const { data: hidden, error } = await supabase
    .from("shops")
    .update({ status: DELETED_SHOP_STATUS, marked_for_loading: false })
    .eq("id", id)
    .select("id")

  if (error || !hidden?.length) {
    await supabase.from("recycle_bin").delete().eq("id", binId)
    throw error || new Error("Shop not found")
  }
}
