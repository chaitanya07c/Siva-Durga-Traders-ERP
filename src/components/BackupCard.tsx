import { useEffect, useState } from "react"
import { Download, ShieldCheck } from "lucide-react"
import { toast } from "sonner"
import { downloadBackup, getBackupStatus, type BackupStatus } from "@/lib/backup"
import { formatDate } from "@/lib/utils"

const DAY = 24 * 60 * 60 * 1000

const isOlderThan = (when: string | null, days: number) => !when || Date.now() - new Date(when).getTime() > days * DAY

/** Settings > General, shown to the owner only. The database checks this too. */
export function BackupCard({ lang }: { lang: "en" | "te" }) {
  const te = lang === "te"
  const [status, setStatus] = useState<BackupStatus | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [downloading, setDownloading] = useState(false)

  useEffect(() => {
    let current = true
    getBackupStatus().then((s) => {
      if (!current) return
      setStatus(s)
      setLoaded(true)
    })
    return () => { current = false }
  }, [])

  const handleDownload = async () => {
    setDownloading(true)
    try {
      const count = await downloadBackup()
      const n = new Intl.NumberFormat("en-IN").format(count)
      toast.success(te ? `బ్యాకప్ డౌన్‌లోడ్ అయింది (${n} రికార్డులు)` : `Backup downloaded (${n} records)`)
      setStatus(await getBackupStatus())
    } catch (err) {
      console.error("Backup download failed:", err)
      toast.error(te ? "బ్యాకప్ డౌన్‌లోడ్ కాలేదు. మళ్లీ ప్రయత్నించండి." : "Backup could not be downloaded. Please try again.")
    } finally {
      setDownloading(false)
    }
  }

  const when = (value: string | null) =>
    value
      ? `${formatDate(value)} ${new Date(value).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}`
      : te ? "ఇంకా లేదు" : "Not yet"

  const tone = (late: boolean) => (late ? "font-bold text-amber-700 dark:text-amber-400" : "font-bold text-green-600")

  return (
    <div>
      <h2 className="text-lg font-semibold mb-4 border-b pb-2 flex items-center gap-2">
        <ShieldCheck className="w-5 h-5 text-primary" /> {te ? "డేటా బ్యాకప్" : "Data Backup"}
      </h2>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2 text-sm">
          {loaded && !status && (
            <p className="text-amber-700 dark:text-amber-400">
              {te ? "బ్యాకప్ వివరాలు చూపించలేకపోతున్నాం." : "Backup details could not be loaded."}
            </p>
          )}
          {status && (
            <>
              <p>
                <span className="font-medium">{te ? "చివరి ఆటోమేటిక్ బ్యాకప్:" : "Last automatic backup:"}</span>{" "}
                <span className={tone(isOlderThan(status.last_backup, 2))}>{when(status.last_backup)}</span>
              </p>
              <p>
                <span className="font-medium">{te ? "మీరు చివరిగా డౌన్‌లోడ్ చేసింది:" : "Last downloaded by you:"}</span>{" "}
                <span className={tone(isOlderThan(status.last_download, 7))}>{when(status.last_download)}</span>
              </p>
            </>
          )}
          <p className="text-muted-foreground">
            {te
              ? "ప్రతి రాత్రి ఆటోమేటిక్‌గా బ్యాకప్ అవుతుంది. వారానికి ఒకసారి ఒక కాపీ డౌన్‌లోడ్ చేసి భద్రంగా ఉంచండి. అందులో మీ వ్యాపార రికార్డులన్నీ ఉంటాయి, ఎవరికీ పంపకండి."
              : "A backup is made automatically every night. Once a week, download a copy and keep it safe. It holds all your business records, so do not share it."}
          </p>
        </div>
        <button
          onClick={handleDownload}
          disabled={downloading}
          className="shrink-0 bg-primary text-primary-foreground px-4 py-2.5 rounded-lg text-sm font-medium flex items-center justify-center gap-2 hover:bg-primary/90 disabled:opacity-60"
        >
          <Download className="w-4 h-4" />
          {downloading
            ? (te ? "డౌన్‌లోడ్ అవుతోంది..." : "Downloading...")
            : (te ? "బ్యాకప్ డౌన్‌లోడ్" : "Download Backup")}
        </button>
      </div>
    </div>
  )
}
