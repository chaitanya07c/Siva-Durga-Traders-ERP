import { supabase } from "@/lib/supabase"
import { businessName } from "@/lib/business"

export type BackupStatus = {
  last_backup: string | null
  backup_count: number
  last_download: string | null
}

/** Null when it cannot be read, for example before supabase/backups.sql was run. */
export async function getBackupStatus(): Promise<BackupStatus | null> {
  const { data, error } = await supabase.rpc("backup_status")
  if (error) {
    console.error("Backup status failed:", error)
    return null
  }
  return data as BackupStatus
}

/**
 * Saves a file with every business record. The database builds it in one go, so
 * it is not cut off at the API's 1,000-row limit. Returns the number of records.
 */
export async function downloadBackup(): Promise<number> {
  const { data, error } = await supabase.rpc("download_backup")
  if (error) throw error
  if (!data?.tables || !data.row_count) throw new Error("The backup was empty")

  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }))
  const link = document.createElement("a")
  link.href = url
  // The date in India, as 2026-12-25.
  const day = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
  link.download = `${businessName().replace(/[^A-Za-z0-9]+/g, "_")}_Backup_${day}.json`
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return data.row_count
}
