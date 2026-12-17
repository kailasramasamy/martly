export interface BackupStatus {
  /** Null until a manager chooses one */
  folder: string | null
  /** The last good copy */
  at: string | null
  /** Why the latest try failed; null once one works again */
  error: string | null
  /** The folder is on the same disk as the POS, so one broken disk loses both */
  sameDisk: boolean
}

export interface BackupFile {
  name: string
  counterCode: string
  /** yyyy-mm-dd */
  day: string
  savedAt: string
  bytes: number
}

export interface RestoreInput {
  /** Name of the file in the backup folder */
  name: string
  /** The number on the last bill that was printed, when it is known: bills made after the copy are not in it */
  lastBillNo: number | null
  /** The same for returns: credit notes have numbers of their own */
  lastCreditNoteNo: number | null
}

export interface Restored {
  nextInvoiceNo: string | null
  /** Where the data from before was put */
  savedAs: string
}

export const KEPT_BACKUPS = 30
const DAY_MS = 86_400_000
const NAME = /^martly-pos-([A-Z0-9]{1,4}|new)-(\d{4}-\d{2}-\d{2})\.db$/

const two = (n: number) => String(n).padStart(2, "0")
const dayOf = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`

/** One file for each counter and day: several counters can share a folder */
export const backupName = (counterCode: string, at: Date) => `martly-pos-${counterCode || "new"}-${dayOf(at)}.db`

export function parseBackupName(name: string): { counterCode: string; day: string } | null {
  const match = NAME.exec(name)
  return match && { counterCode: match[1], day: match[2] }
}

/** Once a day, and again soon after one failed */
export const isBackupDue = ({ folder, at, error }: BackupStatus, now: Date): boolean =>
  folder !== null && (error !== null || at === null || dayOf(new Date(at)) !== dayOf(now))

/** A few words for managers, or null when all is well */
export function backupWarning({ folder, at, error }: BackupStatus, now: Date): string | null {
  if (folder === null) return "No backup set up"
  if (error !== null) return "Backup failed"
  return at === null || now.getTime() - new Date(at).getTime() > DAY_MS ? "Backup is old" : null
}

/** "31", "000031", or a whole number such as C1/2627/000031 or C1/CN2627/000031; null when it isn't one */
export function parseLastBillNo(text: string): number | null {
  const match = /^(?:[A-Z0-9]{1,4}\/(?:CN)?\d{4}\/)?(\d{1,6})$/i.exec(text.trim())
  return match && Number(match[1]) > 0 ? Number(match[1]) : null
}
