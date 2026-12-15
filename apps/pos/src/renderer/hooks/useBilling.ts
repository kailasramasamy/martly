import { useCallback, useMemo, useRef, useState } from "react"
import { billTotals } from "../../shared/billing"
import { MAX_QTY } from "../../shared/cartKeys"
import { buildReceipt } from "../../shared/receipt"
import type { Payment } from "../../shared/payments"
import type { PosSettings, Product } from "../../shared/types"
import { pos } from "../lib/api"
import { rasterizeText } from "../lib/raster"
import { useCart } from "./useCart"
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
  const { lines, clear } = cart
  const { receipt, setReceipt, print, printBill, reprint } = usePrinter(setNotice)
  const totals = useMemo(() => billTotals(lines), [lines])

  /** Returns once the bill is saved; printing carries on after, so a slow printer never holds up the counter. */
  const checkout = useCallback(async (payments: Payment[]) => {
    if (!settings) return
    const sale = await pos.saveSale({ lines: lines.map((l) => ({ productId: l.product.id, qty: l.qty })), payments })
    // from here the bill exists: empty the cart first, so nothing after this can lead to it being saved twice
    clear()
    setLastSale({ invoiceNo: sale.invoiceNo, payablePaise: sale.totals.payablePaise, payments })
    setNotice({ tone: "info", text: `Bill ${sale.invoiceNo} saved` })
    const data = { invoiceNo: sale.invoiceNo, createdAt: new Date(sale.createdAt), lines, totals: sale.totals, payments }
    printBill(`Bill ${sale.invoiceNo}`, () => buildReceipt(data, settings.store, settings.printer, rasterizeText), payments.some((p) => p.method === "cash"))
  }, [lines, settings, clear, printBill])

  /** A printout that isn't a sale (the settings test page) */
  const printPage = useCallback((bytes: Uint8Array) => {
    setReceipt(bytes)
    setLastSale(null)
    return print({ name: "Test page", bytes, drawer: false })
  }, [print, setReceipt])

  return { ...cart, totals, notice, setNotice, receipt, lastSale, checkout, reprint, printPage }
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
    const lookup = lookUp(barcode, qty)
    lookups.current = Promise.all([lookups.current, lookup])
    return lookup
  }
  /** Resolves once every scan so far is on the bill, so payment never opens on a total that is about to change. */
  const scansDone = () => lookups.current
  return { ...cart, add, changeQty, scan, scansDone }
}
