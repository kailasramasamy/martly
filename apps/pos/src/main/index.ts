import { mkdirSync } from "node:fs"
import { join } from "node:path"
import { app, BrowserWindow, ipcMain, Menu } from "electron"
import { IPC } from "../shared/ipc"
import type { PosSettings, SaleInput } from "../shared/types"
import { openDatabase, type Db } from "./db"
import { downloadProductImage, pendingThumbnails, saveThumbnail, type ResizedImages } from "./images"
import { sendToPrinter } from "./printer"
import { registerDevScanner } from "./devScanner"
import { findByBarcode, listProducts, seedSampleProducts } from "./products"
import { saveSale } from "./sales"
import { searchProducts } from "./search"
import { getSettings, saveSettings } from "./settings"
import { registerThumbnailScheme, serveThumbnails } from "./thumbnailProtocol"

function registerIpc(db: Db, thumbDir: string): void {
  ipcMain.handle(IPC.findByBarcode, (_e, barcode: string) => findByBarcode(db, barcode))
  ipcMain.handle(IPC.saveSale, (_e, input: SaleInput) => saveSale(db, input, getSettings(db).store.counterCode))
  ipcMain.handle(IPC.getSettings, () => getSettings(db))
  ipcMain.handle(IPC.saveSettings, (_e, settings: PosSettings) => saveSettings(db, settings))
  ipcMain.handle(IPC.print, (_e, bytes: Uint8Array) => sendToPrinter(getSettings(db).printer, bytes))
  ipcMain.handle(IPC.listProducts, () => listProducts(db))
  ipcMain.handle(IPC.searchProducts, (_e, query: string) => searchProducts(db, query))
  ipcMain.handle(IPC.pendingThumbnails, () => pendingThumbnails(db))
  ipcMain.handle(IPC.downloadProductImage, (_e, id: string) => downloadProductImage(db, id))
  ipcMain.handle(IPC.saveThumbnail, (_e, id: string, images: ResizedImages) => saveThumbnail(db, thumbDir, id, images))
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

registerThumbnailScheme()

app.whenReady().then(() => {
  // the default menu's shortcuts (Ctrl+R reload, Ctrl+W close, F11 full screen) would lose a bill in progress
  if (app.isPackaged) Menu.setApplicationMenu(null)
  const db = openDatabase(join(app.getPath("userData"), "pos.db"))
  const thumbDir = join(app.getPath("userData"), "thumbnails")
  mkdirSync(thumbDir, { recursive: true })
  // never on a real counter: sample prices must not be sold. The variable is for hardware tests of a packaged build
  if (!app.isPackaged || process.env.MARTLY_POS_SAMPLES === "1") seedSampleProducts(db)
  serveThumbnails(thumbDir)
  registerIpc(db, thumbDir)
  createWindow()
  app.on("window-all-closed", () => {
    db.close()
    app.quit()
  })
})
