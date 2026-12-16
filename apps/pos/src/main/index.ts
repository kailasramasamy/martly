import { mkdirSync } from "node:fs"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { app, BrowserWindow, ipcMain, Menu } from "electron"
import { IPC } from "../shared/ipc"
import type { ItemQuery } from "../shared/items"
import type { MoneyRequest, RefundInput } from "../shared/refunds"
import type { OpenBillLine, PosSettings, SaleInput } from "../shared/types"
import { getBill, listBills, markPrinted, unprintedBills } from "./bills"
import { openDatabase, SqliteError, type Db } from "./db"
import { downloadProductImage, pendingThumbnails, saveThumbnail, type ResizedImages } from "./images"
import { exploreItems, itemSales } from "./items"
import { holdBill, listHeldBills, loadCurrentBill, resumeHeldBill, saveCurrentBill } from "./openBills"
import { approveMoney, confirmMoney, dropMoney, pendingMoney } from "./pendingMoney"
import { managerPin } from "./pin"
import { sendToPrinter } from "./printer"
import { registerDevScanner } from "./devScanner"
import { findByBarcode, listProducts, seedSampleProducts } from "./products"
import { saveRefund } from "./refunds"
import { saveSale } from "./sales"
import { searchProducts } from "./search"
import { getSettings, saveSettings } from "./settings"
import { registerThumbnailScheme, serveThumbnails } from "./thumbnailProtocol"

/** Receipts on their way to the printer; closing the POS waits for them, so they're recorded as printed */
const printing = new Set<Promise<unknown>>()
const CLOSE_WAIT_MS = 5000

/** The receipt is out by now: failing to note that must not look like a failed print, or it would print twice. */
function recordPrinted(db: Db, saleId: string): void {
  if (!db.open) return
  try {
    markPrinted(db, saleId)
  } catch (err) {
    if (!(err instanceof SqliteError)) throw err
    console.error(`Bill ${saleId} printed but could not be marked: ${err.message}`)
  }
}

function registerIpc(db: Db, thumbDir: string): void {
  ipcMain.handle(IPC.findByBarcode, (_e, barcode: string) => findByBarcode(db, barcode))
  ipcMain.handle(IPC.saveSale, (_e, input: SaleInput) => saveSale(db, input, getSettings(db).store.counterCode))
  ipcMain.handle(IPC.getSettings, () => getSettings(db))
  ipcMain.handle(IPC.saveSettings, (_e, settings: PosSettings) => saveSettings(db, settings))
  ipcMain.handle(IPC.print, async (_e, bytes: Uint8Array, saleId?: string) => {
    const { printer } = getSettings(db)
    const onPrinted = () => saleId && recordPrinted(db, saleId)
    // while developing, the preview stands in for a printer; on a counter it means no paper came out
    if (printer.transport === "preview" && !app.isPackaged) onPrinted()
    const job = sendToPrinter(printer, bytes, onPrinted)
    printing.add(job)
    return job.finally(() => printing.delete(job))
  })
  ipcMain.handle(IPC.saveCurrentBill, (_e, lines: OpenBillLine[]) => saveCurrentBill(db, lines))
  ipcMain.handle(IPC.loadCurrentBill, () => loadCurrentBill(db))
  ipcMain.handle(IPC.holdBill, (_e, lines: OpenBillLine[], note: string) => holdBill(db, lines, note))
  ipcMain.handle(IPC.listHeldBills, () => listHeldBills(db))
  ipcMain.handle(IPC.resumeHeldBill, (_e, id: string, onScreen: OpenBillLine[]) => resumeHeldBill(db, id, onScreen))
  const pin = managerPin(db)
  ipcMain.handle(IPC.hasPin, () => pin.isSet())
  ipcMain.handle(IPC.setPin, (_e, next: string, current: string) => pin.set(next, current))
  ipcMain.handle(IPC.approveMoney, (_e, request: MoneyRequest, entered: string) => {
    pin.check(entered)
    approveMoney(db, request, getSettings(db).store.counterCode)
  })
  ipcMain.handle(IPC.confirmMoney, () => confirmMoney(db, getSettings(db).store.counterCode))
  ipcMain.handle(IPC.dropMoney, () => dropMoney(db))
  ipcMain.handle(IPC.pendingMoney, () => pendingMoney(db))
  ipcMain.handle(IPC.refund, (_e, input: RefundInput, entered: string) => {
    pin.check(entered)
    return saveRefund(db, input, getSettings(db).store.counterCode)
  })
  ipcMain.handle(IPC.listBills, (_e, search: string) => listBills(db, search))
  ipcMain.handle(IPC.getBill, (_e, id: string) => getBill(db, id))
  ipcMain.handle(IPC.unprintedBills, () => unprintedBills(db))
  ipcMain.handle(IPC.exploreItems, (_e, query: ItemQuery) => exploreItems(db, query))
  ipcMain.handle(IPC.itemSales, (_e, productId: string) => itemSales(db, productId))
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

/** Opening the POS again shows the one that's running: two would share one unfinished bill, and it could be paid twice. */
function showRunningPos(): void {
  const [win] = BrowserWindow.getAllWindows()
  // no window: it's still closing, so open it afresh once it has
  // (an AppImage runs from a temporary folder that's gone by then, so it names its own file)
  if (!win) return app.relaunch(process.env.APPIMAGE ? { execPath: process.env.APPIMAGE } : undefined)
  if (win.isMinimized()) win.restore()
  win.focus()
}

function start(): void {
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
  app.on("window-all-closed", async () => {
    await Promise.race([Promise.allSettled(printing), sleep(CLOSE_WAIT_MS)])
    db.close()
    app.quit()
  })
}

if (app.requestSingleInstanceLock()) {
  registerThumbnailScheme()
  app.on("second-instance", showRunningPos)
  void app.whenReady().then(start)
} else {
  app.quit()
}
