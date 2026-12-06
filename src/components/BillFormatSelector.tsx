import { FileText, PackageCheck } from "lucide-react"
import { t } from "@/lib/i18n"
import type { SalesBillFormat } from "@/lib/salesPdfUtils"

interface BillFormatSelectorProps {
  lang: "en" | "te"
  value: SalesBillFormat
  onChange: (format: SalesBillFormat) => void
  rememberPreference: boolean
  onRememberChange: (remember: boolean) => void
  hasSavedPreference?: boolean
  compact?: boolean
}

export function BillFormatSelector({
  lang,
  value,
  onChange,
  rememberPreference,
  onRememberChange,
  hasSavedPreference = false,
  compact = false,
}: BillFormatSelectorProps) {
  return (
    <div className="space-y-2.5 text-left">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {t("selectBillFormat", lang)}
        </span>
        {hasSavedPreference && (
          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
            {t("savedBuyerPreference", lang)}
          </span>
        )}
      </div>

      <div className={`grid gap-2 ${compact ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}>
        <button
          type="button"
          onClick={() => onChange("detailed")}
          className={`flex items-start gap-3 p-3 rounded-xl border text-left transition-all ${
            value === "detailed"
              ? "border-primary bg-primary/5 ring-1 ring-primary"
              : "border-border hover:bg-muted/40"
          }`}
        >
          <div className={`p-2 rounded-lg shrink-0 ${value === "detailed" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
            <FileText className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-foreground leading-tight">
              {t("detailedBillWithCost", lang)}
            </div>
            {!compact && (
              <p className="text-xs text-muted-foreground mt-1 leading-snug">
                {t("detailedBillDesc", lang)}
              </p>
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onChange("quantity_only")}
          className={`flex items-start gap-3 p-3 rounded-xl border text-left transition-all ${
            value === "quantity_only"
              ? "border-primary bg-primary/5 ring-1 ring-primary"
              : "border-border hover:bg-muted/40"
          }`}
        >
          <div className={`p-2 rounded-lg shrink-0 ${value === "quantity_only" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
            <PackageCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-foreground leading-tight">
              {t("quantityOnlyBill", lang)}
            </div>
            {!compact && (
              <p className="text-xs text-muted-foreground mt-1 leading-snug">
                {t("quantityOnlyBillDesc", lang)}
              </p>
            )}
          </div>
        </button>
      </div>

      <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none pt-0.5">
        <input
          type="checkbox"
          className="rounded border-input accent-primary"
          checked={rememberPreference}
          onChange={(e) => onRememberChange(e.target.checked)}
        />
        <span>{t("rememberBuyerPreference", lang)}</span>
      </label>
    </div>
  )
}
