import { BrowserWindow, dialog, ipcMain } from "electron"
import { isBackupDue, type RestoreInput } from "../shared/backup"
import { IPC } from "../shared/ipc"
import type { CounterBackups } from "./backup"
import type { Db } from "./db"
import type { CounterSession } from "./session"
import { approvingManager } from "./staff"

const CHECK_EVERY_MS = 10 * 60_000

/** Once a day; one that failed is tried again every few minutes. Billing never waits for it. */
export function startDailyBackup(backups: CounterBackups): () => void {
  const check = () => void backups.status().then((status) => (isBackupDue(status, new Date()) ? backups.run() : undefined))
  check()
  const timer = setInterval(check, CHECK_EVERY_MS)
  return () => clearInterval(timer)
}

/** Anyone may see whether backups work; the rest is for managers. */
export function registerBackupIpc(db: Db, session: CounterSession, backups: CounterBackups): void {
  ipcMain.handle(IPC.backupStatus, () => backups.status())
  ipcMain.handle(IPC.chooseBackupFolder, async (event) => {
    session.requireManager()
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return null
    const { filePaths } = await dialog.showOpenDialog(win, { title: "Where should backups go?", properties: ["openDirectory", "createDirectory"] })
    return filePaths[0] ?? null
  })
  ipcMain.handle(IPC.setBackupFolder, async (_e, folder: string) => {
    session.requireManager()
    await backups.setFolder(folder)
    return backups.status()
  })
  ipcMain.handle(IPC.backupNow, async () => {
    session.requireManager()
    await backups.run()
    return backups.status()
  })
  ipcMain.handle(IPC.listBackups, () => {
    session.requireManager()
    return backups.list()
  })
  ipcMain.handle(IPC.restoreBackup, async (_e, input: RestoreInput, pin: string) => {
    session.requireManager()
    approvingManager(db, pin)
    const restored = await backups.restore(input)
    // the people in the backup may be others
    session.logOut()
    return restored
  })
}
