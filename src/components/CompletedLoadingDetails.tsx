import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { supabase } from "@/lib/supabase"
import type { CompletedLoading, Material, Purchase, PurchaseItem, Shop } from "@/types/database"
import { t } from "@/lib/i18n"
import { formatDate } from "@/lib/utils"

type Lang = "en" | "te"

type Bill = Pick<Purchase, "id" | "date" | "grand_total" | "payment_status"> & {
  purchase_items: (Pick<PurchaseItem, "id" | "item_name" | "quantity" | "unit" | "rate" | "total"> & {
    materials: Pick<Material, "name" | "name_te"> | null
  })[]
}

type Props = {
  loading: CompletedLoading & { shops?: Pick<Shop, "name" | "name_te"> | null }
  lang: Lang
  onClose: () => void
}

const rupees = (value: number) => `₹${Number(value || 0).toLocaleString("en-IN")}`

/** Shows one completed loading and, when its bill number matches one of the shop's bills, that bill. Read-only. */
export function CompletedLoadingDetails({ loading, lang, onClose }: Props) {
  const te = lang === "te"
  const billNumber = loading.purchase_bill_number
  // undefined = still looking
  const [bill, setBill] = useState<Bill | null | undefined>(billNumber ? undefined : null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!billNumber) return
    let cancelled = false
    supabase
      .from("purchases")
      .select("id, date, grand_total, payment_status, purchase_items(id, item_name, quantity, unit, rate, total, materials(name, name_te))")
      .eq("bill_number", billNumber)
      .eq("shop_id", loading.shop_id)
      .limit(1)
      .then(({ data, error }) => {
        if (cancelled) return
        setFailed(!!error)
        setBill((data?.[0] as unknown as Bill | undefined) ?? null)
      })
    return () => {
      cancelled = true
    }
  }, [billNumber, loading.shop_id])

  const shopName = te && loading.shops?.name_te ? loading.shops.name_te : loading.shop_name

  const details: [string, string][] = [
    [t("loadingDate", lang), formatDate(loading.loading_date)],
    [te ? "పూర్తయిన సమయం" : "Completed On", new Date(loading.completed_at).toLocaleString("en-IN")],
    [t("type", lang), loading.shop_type],
    [t("billNo", lang), billNumber ? `#${billNumber}` : "-"],
    [t("amount", lang), rupees(loading.purchase_amount)],
  ]

  const billMessage = !billNumber
    ? te
      ? "ఈ లోడింగ్‌కు బిల్లు సంఖ్య నమోదు చేయలేదు."
      : "No bill number was entered for this loading."
    : failed
      ? te
        ? "బిల్లును తెరవలేకపోయాము. మళ్లీ ప్రయత్నించండి."
        : "Could not open the bill. Please try again."
      : bill === undefined
        ? `${t("loading", lang)}...`
        : te
          ? `ఈ దుకాణానికి యాప్‌లో #${billNumber} బిల్లు లేదు.`
          : `There is no bill #${billNumber} for this shop in the app.`

  const paymentsLink = `/payments?${new URLSearchParams({
    q: loading.shops?.name ?? loading.shop_name,
    type: loading.shop_type,
    tab: bill?.payment_status === "Completed" ? "Completed" : "Pending",
  })}`

  return (
    <div className="!mt-0 fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={shopName}
        className="bg-background w-full max-w-lg rounded-2xl shadow-xl overflow-hidden flex flex-col modal-height"
        onClick={e => e.stopPropagation()}
      >
        <div className="p-5 border-b">
          <h2 className="text-lg font-bold">{shopName}</h2>
          <p className="text-sm text-muted-foreground">{t("completedLoading", lang)}</p>
        </div>

        <div className="p-5 space-y-5 overflow-auto">
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {details.map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="font-medium">{value}</dd>
              </div>
            ))}
          </dl>

          {bill ? (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">
                {t("billNo", lang)} #{billNumber} · {formatDate(bill.date)}
              </h3>
              <div className="border rounded-lg overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-muted text-muted-foreground">
                    <tr>
                      <th className="px-1.5 sm:px-3 py-2">{t("name", lang)}</th>
                      <th className="px-1.5 sm:px-3 py-2 text-right">{t("quantity", lang)}</th>
                      <th className="px-1.5 sm:px-3 py-2 text-right">{t("rate", lang)}</th>
                      <th className="px-1.5 sm:px-3 py-2 text-right">{t("amount", lang)}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bill.purchase_items.map(item => (
                      <tr key={item.id} className="border-t">
                        <td className="px-1.5 sm:px-3 py-2">{(te && item.materials?.name_te) || item.item_name || item.materials?.name || "-"}</td>
                        <td className="px-1.5 sm:px-3 py-2 text-right">{item.quantity} {item.unit}</td>
                        <td className="px-1.5 sm:px-3 py-2 text-right">{rupees(item.rate)}</td>
                        <td className="px-1.5 sm:px-3 py-2 text-right">{rupees(item.total)}</td>
                      </tr>
                    ))}
                    <tr className="border-t font-bold">
                      <td className="px-1.5 sm:px-3 py-2" colSpan={3}>{t("grandTotal", lang)}</td>
                      <td className="px-1.5 sm:px-3 py-2 text-right">{rupees(bill.grand_total)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground bg-muted/50 rounded-lg p-3">{billMessage}</p>
          )}
        </div>

        <div className="p-4 border-t flex justify-end gap-2">
          {bill && (
            <Link to={paymentsLink} className="px-4 py-2 rounded-lg text-sm font-medium bg-primary text-primary-foreground">
              {te ? "చెల్లింపులలో తెరవండి" : "Open in Payments"}
            </Link>
          )}
          <button onClick={onClose} className="px-4 py-2 border rounded-lg text-sm">
            {t("close", lang)}
          </button>
        </div>
      </div>
    </div>
  )
}
