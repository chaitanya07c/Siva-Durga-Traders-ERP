import { useState } from "react"
import { Copy, Pencil } from "lucide-react"
import { toast } from "sonner"
import { badPhonePeNumber, mobileDigits } from "@/lib/phonePeNumber"

type Props = {
  lang: "en" | "te"
  phonePeNumber: string | null | undefined
  /** The contact number, offered when no PhonePe number is saved. */
  mobile: string | null | undefined
  onCopy: (number: string) => void
  /** Throws if the number could not be saved. */
  onSave: (number: string | null) => Promise<void>
}

/** The number to paste in PhonePe, with a copy button and a way to add or change it. */
export function PhonePeNumber({ lang, phonePeNumber, mobile, onCopy, onSave }: Props) {
  const text = (en: string, te: string) => (lang === "te" ? te : en)
  const [draft, setDraft] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const own = phonePeNumber?.trim() || ""
  const number = own || mobileDigits(mobile) || mobile?.trim() || ""

  const save = async () => {
    const typed = (draft ?? "").trim()
    const digits = mobileDigits(typed)
    if (typed && !digits) return toast.error(badPhonePeNumber(lang))
    setSaving(true)
    try {
      await onSave(digits)
      setDraft(null)
      toast.success(digits ? text("PhonePe number saved", "PhonePe నంబర్ సేవ్ అయింది") : text("PhonePe number removed", "PhonePe నంబర్ తీసివేయబడింది"))
    } catch (err) {
      console.error("Saving the PhonePe number failed:", err)
      toast.error(text("The PhonePe number was not saved. Please try again.", "PhonePe నంబర్ సేవ్ కాలేదు. మళ్లీ ప్రయత్నించండి."))
    } finally {
      setSaving(false)
    }
  }

  if (draft !== null) {
    return (
      <div className="space-y-2">
        <label htmlFor="pay-phonepe-number" className="block text-sm font-semibold">{text("PhonePe number", "PhonePe నంబర్")}</label>
        <div className="flex gap-2">
          <input
            id="pay-phonepe-number"
            type="tel"
            autoFocus
            autoComplete="off"
            className="flex-1 min-w-0 border rounded-lg px-3 py-2 text-base bg-background"
            value={draft}
            onChange={e => setDraft(e.target.value)}
            placeholder="9876543210"
          />
          <button
            type="button"
            onClick={save}
            disabled={saving || (!own && !draft.trim())}
            className="px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50"
          >
            {text("Save", "సేవ్")}
          </button>
        </div>
        <button type="button" onClick={() => setDraft(null)} className="text-xs font-medium underline">{text("Cancel", "రద్దు చేయండి")}</button>
      </div>
    )
  }

  if (!number) {
    return (
      <button type="button" onClick={() => setDraft("")} className="w-full border rounded-xl py-3 text-sm font-semibold hover:bg-muted">
        {text("Add PhonePe number", "PhonePe నంబర్ జోడించండి")}
      </button>
    )
  }

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs text-muted-foreground">{own ? text("PhonePe number", "PhonePe నంబర్") : text("Contact number", "కాంటాక్ట్ నంబర్")}</div>
          <div className="text-lg font-semibold whitespace-nowrap">{number}</div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button type="button" onClick={() => onCopy(number)} className="flex items-center border rounded-lg px-3 py-2.5 text-sm font-semibold hover:bg-muted">
            <Copy className="w-4 h-4 mr-2 shrink-0" />
            {text("Copy", "కాపీ")}
          </button>
          <button
            type="button"
            onClick={() => setDraft(own)}
            className="p-2.5 rounded-lg hover:bg-muted"
            aria-label={own ? text("Change the PhonePe number", "PhonePe నంబర్ మార్చండి") : text("Add a different PhonePe number", "వేరే PhonePe నంబర్ జోడించండి")}
          >
            <Pencil className="w-4 h-4" />
          </button>
        </div>
      </div>
      {!own && (
        <p className="text-xs text-muted-foreground">
          {text(
            "No PhonePe number is saved, so this is the contact number. Check the name in PhonePe before you pay.",
            "PhonePe నంబర్ సేవ్ చేయలేదు, కాబట్టి ఇది కాంటాక్ట్ నంబర్. చెల్లించే ముందు PhonePe లో పేరు సరిచూడండి."
          )}
        </p>
      )}
    </div>
  )
}
