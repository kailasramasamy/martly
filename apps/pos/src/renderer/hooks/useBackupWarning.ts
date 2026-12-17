import { useEffect, useState } from "react"
import { backupWarning } from "../../shared/backup"
import { pos } from "../lib/api"

const EVERY_MS = 60_000

/** For managers only: no backup folder, the last backup failed, or it is over a day old. */
export function useBackupWarning(isManager: boolean, dialogOpen: boolean): string | null {
  const [warning, setWarning] = useState<string | null>(null)
  useEffect(() => {
    if (!isManager) return setWarning(null)
    const check = () => void pos.backupStatus().then((status) => setWarning(backupWarning(status, new Date())))
    check()
    const timer = setInterval(check, EVERY_MS)
    return () => clearInterval(timer)
    // checked again when a window closes, as the backup window may have fixed it
  }, [isManager, dialogOpen])
  return warning
}
