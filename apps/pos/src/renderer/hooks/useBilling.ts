import { useCallback, useMemo, useRef, useState } from "react"
import { billTotals } from "../../shared/billing"
import { MAX_QTY } from "../../shared/cartKeys"
import { applyDiscounts } from "../../shared/discounts"
import { aboveMrpText, isAboveMrp, savedPaise } from "../../shared/mrp"
import { ipcErrorMessage } from "../../shared/errors"
import { POINT_PAISE } from "../../shared/points"
import { buildReceipt } from "../../shared/receipt"
import type { SalesReport } from "../../shared/salesReport"
import { buildSalesSlip } from "../../shared/salesSlip"
import { buildRefundSlip, buildUndoSlip } from "../../shared/refundSlip"
import { refundName, type Refund } from "../../shared/refunds"
import type { Payment } from "../../shared/payments"
import { isFullBarcode } from "../../shared/searchSelection"
import type { BillSummary, CheckoutExtras, PosSettings, Product, SavedBill } from "../../shared/types"
import { billedAlready, missedText } from "../../shared/unlisted"
import { kilosText, MAX_LINE_GRAMS, typedQty } from "../../shared/weight"
import { pos } from "../lib/api"
import { rasterizeText } from "../lib/raster"
import { useBillRecord } from "./useBillRecord"
import { useCart } from "./useCart"
import { useCashPaper } from "./useCashPaper"
import { useOpenBills } from "./useOpenBills"
import { usePrinter, type PrintJob } from "./usePrinter"
import { useQuestions } from "./useQuestions"

/** What the cashier needs right after a sale: which bill, and the change to hand back */
export interface LastSale {
  invoiceNo: string
  payablePaise: number
  payments: Payment[]
}

export interface Notice {
  tone: "info" | "error"
  text: string
}

export function useBilling(settings: PosSettings | null) {
  const [notice, setNotice] = useState<Notice | null>(null)
  const [lastSale, setLastSale] = useState<LastSale | null>(null)
  /** Goes up when a price changes: what was found before it is out of date */
  const [priceTurn, setPriceTurn] = useState(0)
  const cart = useLimitedCart(setNotice)
  const { lines, missed, clear, restore } = cart
  const openBills = useOpenBills({ lines, missed, clear, restore, setNotice })
  const receipts = useReceipts(setNotice)
  const { print, clearLast } = receipts
  const cashPaper = useCashPaper((job) => {
    setLastSale(null) // F10 repeats this slip now, not the last bill
    return receipts.printAndSay(job)
  })
  /** With each item's own discount taken off; the bill's discount is added in the payment window */
  const priced = useMemo(() => applyDiscounts(lines, null), [lines])
  const totals = useMemo(() => billTotals(priced), [priced])
  const saved = useMemo(() => savedPaise(priced), [priced])

  /** Returns once the bill is saved; printing carries on after, so a slow printer never holds up the counter. */
  const checkout = useCallback(async (payments: Payment[], { billDiscount, pin, buyer, customer, points }: CheckoutExtras = { billDiscount: null, pin: "", buyer: null, customer: null, points: 0 }) => {
    if (!settings) return
    const sold = lines.map((l) => ({ productId: l.product.id, qty: l.qty, byWeight: l.product.byWeight, ...(l.discount ? { discount: l.discount } : {}) }))
    const sale = await pos.saveSale({ lines: sold, payments, ...(billDiscount ? { billDiscount } : {}), pin, ...(buyer ? { buyer } : {}), ...(customer ? { customer } : {}), ...(points ? { pointsSpent: points } : {}) })
    // from here the bill exists: empty the cart first, so nothing after this can lead to it being saved twice
    clear()
    clearLast()
    // what was due in money: points paid the rest, so the change is worked out on this
    setLastSale({ invoiceNo: sale.invoiceNo, payablePaise: sale.totals.payablePaise - (sale.points?.spent ?? 0) * POINT_PAISE, payments })
    setNotice({ tone: "info", text: `Bill ${sale.invoiceNo} saved` })
    void print({ name: `Bill ${sale.invoiceNo}`, docId: sale.id, drawer: payments.some((p) => p.method === "cash"), build: () => savedReceipt(sale.id) })
  }, [lines, settings, clear, clearLast, print])

  /** A scan while a window that can't use it is open */
  const refuseScan = () => setNotice({ tone: "error", text: "Scan not added: close this window, then scan again" })
  /** A printout that isn't a sale (the settings test page) */
  const printPage = (bytes: Uint8Array) => {
    setLastSale(null)
    return print({ name: "Test page", drawer: false, build: () => bytes })
  }
  /** A bill chosen from Past bills: its card would be about another sale, so the Last bill card goes away */
  const printPastBill = (bill: BillSummary) => {
    if (receipts.refuseIfPrinting()) return Promise.resolve()
    setLastSale(null)
    return receipts.printAndSay({ name: `Bill ${bill.invoiceNo}`, docId: bill.id, drawer: false, build: () => savedReceipt(bill.id) })
  }
  /** The latest slip of a refund: its own, or that of undoing it. Right after either, it also opens the drawer for cash */
  const printRefund = (bill: Pick<SavedBill, "id" | "invoiceNo">, refund: Refund, opensDrawer: boolean) => {
    setLastSale(null)
    const { id, method } = refund.undo ?? refund
    const drawer = opensDrawer && method === "cash" && refund.totals.payablePaise > 0
    return receipts.printAndSay({ name: refundName(refund, bill), docId: id, drawer, build: () => refundSlip(bill.id, id) })
  }
  return { ...cart, lines: priced, ...cashPaper, printSales: receipts.printSales, refuseIfPrinting: receipts.refuseIfPrinting, openBills, totals, savedPaise: saved, priceTurn, pricesChanged: () => setPriceTurn((turn) => turn + 1), notice, setNotice, lastSale, lastPrintout: receipts.last, checkout, reprint: receipts.reprint, refuseScan, printPage, printPastBill, printRefund }
}

/** Paper for a saved bill. The bill and the settings are read just before printing: it may have printed, or they may have changed, since. */
async function savedReceipt(saleId: string): Promise<Uint8Array> {
  const [bill, { store, printer }] = await Promise.all([pos.getBill(saleId), pos.getSettings()])
  if (!bill) throw new Error("Bill not found")
  return buildReceipt({ ...bill, createdAt: new Date(bill.createdAt), duplicate: bill.printed }, store, printer, rasterizeText)
}

async function salesSlip(report: SalesReport): Promise<Uint8Array> {
  const { store, printer } = await pos.getSettings()
  return buildSalesSlip(report, store, printer, rasterizeText)
}

/** docId: a refund, or the undoing of one */
async function refundSlip(saleId: string, docId: string): Promise<Uint8Array> {
  const [bill, { store, printer }] = await Promise.all([pos.getBill(saleId), pos.getSettings()])
  const refund = bill?.refunds.find((r) => r.id === docId || r.undo?.id === docId)
  if (!bill || !refund) throw new Error("Refund not found")
  if (refund.undo?.id === docId) return buildUndoSlip(refund, refund.undo, bill, store, printer, rasterizeText)
  return buildRefundSlip(refund, bill, store, printer, rasterizeText)
}

/** Printing of saved bills and refunds: first prints, copies marked DUPLICATE, and F10. */
function useReceipts(setNotice: (notice: Notice) => void) {
  const { last, setLast, print, retryFailed, isPrinting } = usePrinter(setNotice)
  const clearLast = useCallback(() => setLast(null), [setLast])

  const refuseIfPrinting = (): boolean => {
    if (isPrinting()) setNotice({ tone: "info", text: "Still printing…" })
    return isPrinting()
  }
  /** For prints someone asked for: says so when it has gone to the printer */
  const printAndSay = async (job: PrintJob): Promise<void> => {
    if (await print(job)) setNotice({ tone: "info", text: `${job.name} sent to the printer` })
  }
  /** F10: whatever failed to print, or else the last printout again */
  const reprint = () => {
    if (refuseIfPrinting()) return
    if (retryFailed() || !last) return
    void printAndSay({ name: last.name, docId: last.docId, drawer: false, build: last.build })
  }
  /** Printed from the figures on screen, as only a manager may read them again */
  const printSales = (report: SalesReport) => {
    if (!refuseIfPrinting()) void printAndSay({ name: "Sales summary", drawer: false, once: true, build: () => salesSlip(report) })
  }
  return { last, clearLast, print, printAndSay, refuseIfPrinting, reprint, printSales }
}

/** The cart as scans and keys use it: says so when an item isn't found or a quantity is too large. */
function useLimitedCart(setNotice: (notice: Notice | null) => void) {
  const cart = useCart()
  const { lines, missed, add: addLine, changeQty: changeLine, dropTarget, miss } = cart
  const { question, ask, next } = useQuestions()
  const { noteLess, takeOff, clearBill } = useBillRecord({ lines, setQty: cart.setQty, clear: cart.clear, setNotice })
  const lineOf = (productId: string) => lines.find((l) => l.product.id === productId)

  const refuse = (text: string) => setNotice({ tone: "error", text })
  const fits = (product: Product, extra: number) => {
    const qty = lines.find((l) => l.product.id === product.id)?.qty ?? 0
    if (extra <= 0 || qty + extra <= (product.byWeight ? MAX_LINE_GRAMS : MAX_QTY)) return true
    refuse(`Not added: one item can't go over ${product.byWeight ? kilosText(MAX_LINE_GRAMS) : MAX_QTY} on a bill`)
    return false
  }
  /** False when it would be too much for one row */
  const addQty = (product: Product, qty: number): boolean => {
    // the refused item becomes the highlighted one, so "6*" typed next corrects it and not another
    if (!fits(product, qty)) {
      cart.highlight(lines.findIndex((l) => l.product.id === product.id))
      return false
    }
    setNotice(null)
    addLine(product, qty)
    return true
  }
  /** False when that number isn't possible */
  const addTyped = (product: Product, typed: number | null): boolean => {
    const qty = typedQty(product, typed ?? 1)
    if (typeof qty === "number") return addQty(product, qty)
    refuse(`Not added. ${qty}`)
    // "6*" typed next must not change the item scanned before it
    dropTarget()
    return false
  }
  /** typed: the number in "6*", null without one. An item sold by weight then asks for it; one with two MRPs asks which */
  const add = (product: Product, typed: number | null = null) => {
    if (product.second) ask("mrp", product, { typed })
    else if (product.byWeight && typed === null) ask("weight", product)
    else addTyped(product, typed)
  }
  /** "6*" on its own sets the highlighted row */
  const setTyped = (typed: number) => {
    const { highlightedLine: line, highlightedMissed: row } = cart
    const product = line?.product ?? { name: "This item", byWeight: false }
    const qty = typedQty(product, typed)
    if (typeof qty === "string") return refuse(qty)
    if (line) {
      noteLess(line, qty)
      cart.setQty(line.product.id, qty)
    } else if (row) cart.setMissed(row.barcode, qty)
    setNotice(null)
  }
  const changeQty = (product: Product, delta: number) => {
    if (product.byWeight) ask("weight", product, { replaces: true })
    else if (fits(product, delta)) {
      const line = lineOf(product.id)
      if (line) noteLess(line, line.qty + delta)
      changeLine(product.id, delta)
    }
  }
  /** The weight was typed */
  const weighed = (grams: number): null => {
    if (!question) return null
    const line = lineOf(question.product.id)
    if (question.replaces && line) noteLess(line, grams)
    if (question.replaces) cart.setQty(question.product.id, grams)
    // a red row stays until its item is really billed
    else if (addQty(question.product, grams) && question.missed) cart.setMissed(question.missed, 0)
    next()
    return null
  }
  const choseMrp = (pack: Product) => {
    if (question && addTyped(pack, question.typed) && question.missed) cart.setMissed(question.missed, 0)
    next()
  }
  const noAnswer = () => {
    // "2*" typed next must not change the item scanned before it
    if (question && !question.replaces && !question.missed) dropTarget()
    next()
  }
  /** Only a barcode becomes a red row, not a search that was typed */
  const missOrDrop = (code: string, typed: number | null, scanned: boolean): boolean => {
    const isBarcode = scanned || isFullBarcode(code)
    // a weight says nothing about how many there are
    if (isBarcode) miss(code, typed !== null && Number.isInteger(typed) ? typed : 1)
    // "6*" typed after a search that found nothing must not change the item scanned before it
    else dropTarget()
    return isBarcode
  }
  const lookUp = async (code: string, typed: number | null, scanned: boolean): Promise<boolean> => {
    const product = (await pos.findByBarcode(code)) ?? billedAlready(lines, code)
    if (product) add(product, typed)
    else {
      const isRow = missOrDrop(code, typed, scanned)
      setNotice({ tone: "error", text: isRow ? `Not billed: ${code} isn't in the list. Press Enter to type its price, or Delete to remove it` : `No item has the barcode "${code}"` })
    }
    return product !== undefined
  }
  const lookups = useRef<Promise<unknown>>(Promise.resolve())
  /** True when the barcode was found. */
  const scan = (barcode: string, typed: number | null = null, scanned = true): Promise<boolean> => {
    const code = barcode.trim()
    // never rejects: payment and hold wait for every lookup, so a failed one must not block them for good
    const lookup = lookUp(code, typed, scanned).catch((err: unknown) => {
      const isRow = missOrDrop(code, typed, scanned)
      setNotice({ tone: "error", text: `${isRow ? "Not billed, press Enter to try again" : "The search failed, try again"}: ${ipcErrorMessage(err)}` })
      return false
    })
    lookups.current = Promise.all([lookups.current, lookup])
    return lookup
  }
  /** Resolves once every scan so far is on the bill, so payment never opens on a total that is about to change. */
  const scansDone = () => lookups.current
  /** A red row becomes a line of the bill */
  const billMissed = (barcode: string, product: Product) => {
    const qty = missed.find((m) => m.barcode === barcode)?.qty
    if (!qty) return
    if (product.second) return ask("mrp", product, { typed: qty, missed: barcode })
    if (product.byWeight) return ask("weight", product, { missed: barcode })
    if (!fits(product, qty)) return
    cart.setMissed(barcode, 0)
    addQty(product, qty)
  }
  const aboveMrp = lines.findIndex((l) => isAboveMrp(l.product))
  /** A red row, or an item priced above its MRP */
  const cannotPay = missed.length > 0 || aboveMrp >= 0
  const pointToProblem = () => {
    cart.highlight(missed.length > 0 ? lines.length : aboveMrp)
    if (missed.length > 0) refuse(`${missedText(missed)}: press Enter to type the price, or Delete to remove it`)
    else refuse(`${lines[aboveMrp].product.name} can't be billed: ${aboveMrpText(lines[aboveMrp].product)}. Press Delete to take it off, and tell a manager`)
  }
  return { ...cart, takeOff, clearBill, add, setTyped, changeQty, question, weighed, choseMrp, noAnswer, scan, scansDone, billMissed, cannotPay, pointToProblem }
}
