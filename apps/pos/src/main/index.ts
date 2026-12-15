import { join } from "node:path"
import { app, BrowserWindow, ipcMain } from "electron"
import { IPC } from "../shared/ipc"
import type { PosSettings, SaleInput } from "../shared/types"
import { openDatabase, type Db } from "./db"
import { sendToPrinter } from "./printer"
import { registerDevScanner } from "./devScanner"
import { findByBarcode, listProducts, seedSampleProducts } from "./products"
import { saveSale } from "./sales"
import { searchProducts } from "./search"
import { getSettings, saveSettings } from "./settings"

function registerIpc(db: Db): void {
  ipcMain.handle(IPC.findByBarcode, (_e, barcode: string) => findByBarcode(db, barcode))
  ipcMain.handle(IPC.saveSale, (_e, input: SaleInput) => saveSale(db, input, getSettings(db).store.counterCode))
  ipcMain.handle(IPC.getSettings, () => getSettings(db))
  ipcMain.handle(IPC.saveSettings, (_e, settings: PosSettings) => saveSettings(db, settings))
  ipcMain.handle(IPC.print, (_e, bytes: Uint8Array) => sendToPrinter(getSettings(db).printer, bytes))
  ipcMain.handle(IPC.listProducts, () => listProducts(db))
  ipcMain.handle(IPC.searchProducts, (_e, query: string) => searchProducts(db, query))
  if (!app.isPackaged) registerDevScanner()
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1366,
    height: 768,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(import.meta.dirname, "../preload/index.cjs"),
      contextIsolation: true,
      sandbox: true,
    },
  })
  win.once("ready-to-show", () => win.maximize())
  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) void win.loadURL(devUrl)
  else void win.loadFile(join(import.meta.dirname, "../renderer/index.html"))
}

app.whenReady().then(() => {
  const db = openDatabase(join(app.getPath("userData"), "pos.db"))
  seedSampleProducts(db)
  registerIpc(db)
  createWindow()
  app.on("window-all-closed", () => {
    db.close()
    app.quit()
  })
})
