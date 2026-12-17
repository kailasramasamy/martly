import { ipcMain, type IpcMainInvokeEvent } from "electron"
import { logError } from "./log"

/** ipcMain.handle, with every failure written to the log before it goes back to the screen */
export function handle<A extends unknown[], R>(channel: string, fn: (event: IpcMainInvokeEvent, ...args: A) => R): void {
  ipcMain.handle(channel, async (event, ...args) => {
    try {
      return await fn(event, ...(args as A))
    } catch (err) {
      logError(channel, err)
      throw err
    }
  })
}
