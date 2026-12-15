import { useCallback, useMemo, useRef, useState } from "react"
import { billTotals } from "../../shared/billing"
import { MAX_QTY } from "../../shared/cartKeys"
import { ipcErrorMessage } from "../../shared/errors"
import { buildReceipt } from "../../shared/receipt"
import type { Payment } from "../../shared/payments"
import type { BillSummary, PosSettings, Product } from "../../shared/types"
import { pos } from "../lib/api"
import { rasterizeText } from "../lib/raster"
import { useCart } from "./useCart"
import { useOpenBills } from "./useOpenBills"
import { usePrinter } from "./usePrinter"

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
  const cart = useLimitedCart(setNotice)
  const { lines, clear, restore } = cart
  const openBills = useOpenBills({ lines, clear, restore, setNotice })
  const receipts = useReceipts(settings, setNotice)
  const { print, clearLast } = receipts
  const totals = useMemo(() => billTotals(lines), [lines])

  /** Returns once the bill is saved; printing carries on after, so a slow printer never holds up the counter. */
  const checkout = useCallback(async (payments: Payment[]) => {
    if (!settings) return
    const sale = await pos.saveSale({ lines: lines.map((l) => ({ productId: l.product.id, qty: l.qty })), payments })
    // from here the bill exists: empty the cart first, so nothing after this can lead to it being saved twice
    clear()
    clearLast()
    setLastSale({ invoiceNo: sale.invoiceNo, payablePaise: sale.totals.payablePaise, payments })
    setNotice({ tone: "info", text: `Bill ${sale.invoiceNo} saved` })
    void print({ name: `Bill ${sale.invoiceNo}`, saleId: sale.id, drawer: payments.some((p) => p.method === "cash"), build: () => savedReceipt(sale.id, settings) })
  }, [lines, settings, clear, clearLast, print])

  /** A printout that isn't a sale (the settings test page) */
  const printPage = (bytes: Uint8Array) => {
    setLastSale(null)
    return print({ name: "Test page", drawer: false, build: () => bytes })
  }
  /** A bill chosen from Past bills: its card would be about another sale, so the Last bill card goes away */
  const printPastBill = (bill: BillSummary) => {
    if (receipts.refuseIfPrinting()) return Promise.resolve()
    setLastSale(null)
    return receipts.printSaved(bill.id, bill.invoiceNo)
  }
  return { ...cart, openBills, totals, notice, setNotice, lastSale, lastPrintout: receipts.last, checkout, reprint: receipts.reprint, printPage, printPastBill }
}

/** Read just before printing, so whether it's a duplicate is decided by what has really printed. */
async function savedReceipt(saleId: string, { store, printer }: PosSettings): Promise<Uint8Array> {
  const bill = await pos.getBill(saleId)
  if (!bill) throw new Error("Bill not found")
  return buildReceipt({ ...bill, createdAt: new Date(bill.createdAt), duplicate: bill.printed }, store, printer, rasterizeText)
}

/** Printing of saved bills: first prints, copies marked DUPLICATE, and F10. */
function useReceipts(settings: PosSettings | null, setNotice: (notice: Notice) => void) {
  const { last, setLast, print, retryFailed, isPrinting } = usePrinter(setNotice)
  const clearLast = useCallback(() => setLast(null), [setLast])

  const refuseIfPrinting = (): boolean => {
    if (isPrinting()) setNotice({ tone: "info", text: "Still printing…" })
    return isPrinting()
  }
  const printSaved = async (saleId: string, invoiceNo: string): Promise<void> => {
    if (!settings) return
    const build = () => savedReceipt(saleId, settings)
    if (await print({ name: `Bill ${invoiceNo}`, saleId, drawer: false, build })) setNotice({ tone: "info", text: `Bill ${invoiceNo} sent to the printer` })
  }

  /** F10: whatever failed to print, or else the last printout again */
  const reprint = () => {
    if (refuseIfPrinting()) return
    if (retryFailed() || !last) return
    if (last.saleId) void printSaved(last.saleId, last.name.replace(/^Bill /, ""))
    else void print({ name: last.name, drawer: false, build: () => last.bytes })
  }
  return { last, clearLast, print, printSaved, refuseIfPrinting, reprint }
}

/** The cart as scans and keys use it: says so when an item isn't found or a quantity is too large. */
function useLimitedCart(setNotice: (notice: Notice | null) => void) {
  const cart = useCart()
  const { lines, add: addLine, changeQty: changeLine, dropTarget } = cart

  const fits = (productId: string, extra: number) => {
    const qty = lines.find((l) => l.product.id === productId)?.qty ?? 0
    if (extra <= 0 || qty + extra <= MAX_QTY) return true
    setNotice({ tone: "error", text: `Not added: one item can't go over ${MAX_QTY} on a bill` })
    return false
  }
  const add = (product: Product, qty = 1) => {
    // the refused item becomes the highlighted one, so "6*" typed next corrects it and not another
    if (!fits(product.id, qty)) return cart.highlight(lines.findIndex((l) => l.product.id === product.id))
    setNotice(null)
    addLine(product, qty)
  }
  const changeQty = (productId: string, delta: number) => {
    if (fits(productId, delta)) changeLine(productId, delta)
  }
  const lookUp = async (barcode: string, qty = 1): Promise<boolean> => {
    const code = barcode.trim()
    const product = await pos.findByBarcode(code)
    if (product) add(product, qty)
    else {
      // "6*" typed after a failed scan must not change the item scanned before it
      dropTarget()
      setNotice({ tone: "error", text: `No item has the barcode "${code}"` })
    }
    return product !== null
  }
  const lookups = useRef<Promise<unknown>>(Promise.resolve())
  /** True when the barcode was found. */
  const scan = (barcode: string, qty = 1): Promise<boolean> => {
    // never rejects: payment and hold wait for every lookup, so a failed one must not block them for good
    const lookup = lookUp(barcode, qty).catch((err: unknown) => {
      dropTarget()
      setNotice({ tone: "error", text: `Not added, scan it again: ${ipcErrorMessage(err)}` })
      return false
    })
    lookups.current = Promise.all([lookups.current, lookup])
    return lookup
  }
  /** Resolves once every scan so far is on the bill, so payment never opens on a total that is about to change. */
  const scansDone = () => lookups.current
  return { ...cart, add, changeQty, scan, scansDone }
}
