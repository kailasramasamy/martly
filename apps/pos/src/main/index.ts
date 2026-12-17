import { mkdirSync } from "node:fs"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { app, BrowserWindow, dialog, Menu } from "electron"
import { IPC } from "../shared/ipc"
import type { OpenBill, PosSettings, SaleInput } from "../shared/types"
import { registerItemIpc } from "./itemIpc"
import { logError, startLog, writeLog } from "./log"
import { registerLogIpc } from "./logIpc"
import { registerRecordIpc } from "./recordIpc"
import { counterClock, requireClock } from "./clock"
import { counterBackups, type CounterBackups } from "./backup"
import { registerBackupIpc, startDailyBackup } from "./backupIpc"
import { getBill, listBills, markPrinted, unprintedBills } from "./bills"
import { openDatabase, SqliteError, type Db } from "./db"
import { closeQuestion, currentBillSize, holdBill, listHeldBills, loadCurrentBill, resumeHeldBill, saveCurrentBill } from "./openBills"
import { registerMoneyIpc, registerReportIpc, registerStaffIpc, registerUnlistedIpc } from "./moneyIpc"
import { sendToPrinter } from "./printer"
import { registerDevScanner } from "./devScanner"
import { seedSampleProducts } from "./products"
import { pointsRules } from "../shared/points"
import { registerCustomerIpc } from "./customerIpc"
import { findBuyer, InvalidSaleError, saveSale } from "./sales"
import { gstinProblem } from "../shared/gstin"
import { approvingManager } from "./staff"
import { counterSession } from "./session"
import { getSettings, saveSettings } from "./settings"
import { handle } from "./handle"
import { registerThumbnailScheme, serveThumbnails } from "./thumbnailProtocol"

/** Receipts on their way to the printer; closing the POS waits for them (and for a backup), so they're recorded as printed */
const printing = new Set<Promise<unknown>>()
const CLOSE_WAIT_MS = 5000

/** The receipt is out by now: failing to note that must not look like a failed print, or it would print twice. */
function recordPrinted(db: Db, saleId: string): void {
  if (!db.open) return
  try {
    markPrinted(db, saleId)
  } catch (err) {
    if (!(err instanceof SqliteError)) throw err
    writeLog("error", "print", `Bill ${saleId} printed but could not be marked: ${err.message}`)
  }
}

function registerIpc(db: Db, thumbDir: string, backups: CounterBackups): void {
  const session = counterSession(db)
  registerStaffIpc(db, session)
  registerMoneyIpc(db, session, () => void backups.run())
  registerBackupIpc(db, session, backups)
  registerLogIpc(db, session, backups)
  registerReportIpc(db, session)
  registerUnlistedIpc(db, session)
  registerRecordIpc(db, session)
  registerCustomerIpc(db, session)
  handle(IPC.saveSale, (_e, input: SaleInput) => {
    requireClock(db)
    const staff = session.requireStaff()
    const store = getSettings(db).store
    const { counterCode, discountLimitPct, gstin } = store
    // the seller's GSTIN is what makes it a tax invoice the buyer can claim
    if (input.buyer && (!gstin || gstinProblem(gstin))) throw new InvalidSaleError("Business bills need the shop's GSTIN: set it in Settings (F11), Store")
    // a manager's discount needs no other PIN; a cashier's over the limit needs a manager's
    const approve = (pin: string) => (staff.role === "manager" ? staff.id : approvingManager(db, pin).id)
    return saveSale(db, input, counterCode, session.stamp(), { limitPct: discountLimitPct, approve }, pointsRules(store))
  })
  handle(IPC.findBuyer, (_e, gstin: string) => {
    session.requireStaff()
    return findBuyer(db, gstin)
  })
  handle(IPC.clockStatus, () => counterClock(db))
  handle(IPC.getSettings, () => getSettings(db))
  handle(IPC.saveSettings, (_e, settings: PosSettings) => {
    session.requireManager()
    saveSettings(db, settings)
  })
  handle(IPC.print, async (_e, bytes: Uint8Array, saleId?: string) => {
    const { printer } = getSettings(db)
    const onPrinted = () => saleId && recordPrinted(db, saleId)
    // while developing, the preview stands in for a printer; on a counter it means no paper came out
    if (printer.transport === "preview" && !app.isPackaged) onPrinted()
    const job = sendToPrinter(printer, bytes, onPrinted)
    printing.add(job)
    return job.finally(() => printing.delete(job))
  })
  handle(IPC.saveCurrentBill, (_e, bill: OpenBill) => saveCurrentBill(db, bill))
  handle(IPC.loadCurrentBill, () => loadCurrentBill(db))
  handle(IPC.holdBill, (_e, bill: OpenBill, note: string) => holdBill(db, bill, note))
  handle(IPC.listHeldBills, () => listHeldBills(db))
  handle(IPC.resumeHeldBill, (_e, id: string, onScreen: OpenBill) => resumeHeldBill(db, id, onScreen))
  handle(IPC.listBills, (_e, search: string) => listBills(db, search))
  handle(IPC.getBill, (_e, id: string) => getBill(db, id))
  handle(IPC.unprintedBills, () => unprintedBills(db))
  registerItemIpc(db, session, thumbDir)
  if (!app.isPackaged) registerDevScanner()
}

function createWindow(db: Db): void {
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
  win.once("ready-to-show", () => {
    win.maximize()
    // the POS is the counter's only app: it takes the keys even when started from behind another one
    app.focus({ steal: true })
    win.focus()
  })
  win.on("close", (e) => {
    if (!closeAnyway(win, db)) e.preventDefault()
  })
  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) void win.loadURL(devUrl)
  else void win.loadFile(join(import.meta.dirname, "../renderer/index.html"))
}

/** A bill on screen: the cashier says whether closing was meant. It isn't lost either way, as it comes back on the next start */
function closeAnyway(win: BrowserWindow, db: Db): boolean {
  const question = closeQuestion(currentBillSize(db))
  if (!question) return true
  const choice = dialog.showMessageBoxSync(win, {
    type: "warning",
    title: "A bill is open",
    message: question,
    detail: "The bill comes back when the POS starts again.",
    buttons: ["Keep billing", "Close the POS"],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  })
  return choice === 1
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
  startLog(app.getPath("userData"))
  writeLog("info", "app", `POS ${app.getVersion()} started`)
  // a crash's cause is kept; how it ends stays as it was
  process.on("uncaughtExceptionMonitor", (err) => logError("crash", err))
  process.on("unhandledRejection", (err) => logError("unfinished", err))
  app.on("render-process-gone", (_e, _contents, details) => writeLog("error", "screen", `Screen stopped: ${details.reason}`))
  // the default menu's shortcuts (Ctrl+R reload, Ctrl+W close, F11 full screen) would lose a bill in progress
  if (app.isPackaged) Menu.setApplicationMenu(null)
  const db = openDatabase(join(app.getPath("userData"), "pos.db"))
  const thumbDir = join(app.getPath("userData"), "thumbnails")
  mkdirSync(thumbDir, { recursive: true })
  // never on a real counter: sample prices must not be sold. The variable is for hardware tests of a packaged build
  if (!app.isPackaged || process.env.MARTLY_POS_SAMPLES === "1") seedSampleProducts(db)
  serveThumbnails(thumbDir)
  const backups = counterBackups(db, app.getPath("userData"))
  registerIpc(db, thumbDir, backups)
  const stopBackups = startDailyBackup(backups)
  createWindow(db)
  app.on("window-all-closed", () => app.quit())
  // every way out (the window, Cmd+Q, app.quit) waits here for a print or backup, then closes the data cleanly
  let finishing = false
  let finished = false
  app.on("will-quit", (e) => {
    if (finished) return
    e.preventDefault()
    if (finishing) return
    finishing = true
    stopBackups()
    void Promise.race([Promise.all([Promise.allSettled(printing), backups.idle()]), sleep(CLOSE_WAIT_MS)]).then(() => {
      writeLog("info", "app", "POS closed")
      db.close()
      finished = true
      app.quit()
    })
  })
}

if (app.requestSingleInstanceLock()) {
  registerThumbnailScheme()
  app.on("second-instance", showRunningPos)
  void app.whenReady().then(start)
} else {
  app.quit()
}
