import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { IPC } from "../shared/ipc"
import { BackupError, type CounterBackups } from "./backup"
import type { Db } from "./db"
import { handle } from "./handle"
import { readLog, wholeLog, writeLog } from "./log"
import type { CounterSession } from "./session"
import { getSettings } from "./settings"

const SHOWN_LINES = 300

export function registerLogIpc(db: Db, session: CounterSession, backups: CounterBackups): void {
  // anything on screen that went wrong, as the screen can't write files
  handle(IPC.logProblem, (_e, message: string) => writeLog("error", "screen", String(message)))
  handle(IPC.readLog, () => {
    session.requireManager()
    return readLog(SHOWN_LINES)
  })
  /** Into the backup folder, so a manager can take it away on the USB stick. Returns the file's name */
  handle(IPC.saveLogToBackup, async () => {
    session.requireManager()
    const { folder } = await backups.status()
    if (!folder) throw new BackupError("Choose a backup folder first (Backups tab)")
    const now = new Date()
    const name = `martly-pos-${getSettings(db).store.counterCode || "new"}-log-${now.toISOString().slice(0, 10)}.txt`
    await writeFile(join(folder, name), wholeLog())
    return name
  })
}
