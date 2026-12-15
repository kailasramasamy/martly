import { useCallback, useMemo, useState } from "react"
import { billTotals } from "../../shared/billing"
import { buildReceipt, withDrawerKick } from "../../shared/receipt"
import type { Payment } from "../../shared/payments"
import type { PosSettings, Product } from "../../shared/types"
import { ipcErrorMessage } from "../../shared/errors"
import { pos } from "../lib/api"
import { rasterizeText } from "../lib/raster"
import { useCart } from "./useCart"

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
  const cart = useCart()
  const { lines, clear, add: addLine } = cart
  const [notice, setNotice] = useState<Notice | null>(null)
  const [receipt, setReceipt] = useState<Uint8Array | null>(null)
  const [lastSale, setLastSale] = useState<LastSale | null>(null)
  const totals = useMemo(() => billTotals(lines), [lines])
  const print = usePrint(setNotice)

  const add = useCallback((product: Product, qty = 1) => {
    setNotice(null)
    addLine(product, qty)
  }, [addLine])

  const scan = useCallback(async (barcode: string, qty = 1) => {
    const code = barcode.trim()
    const product = await pos.findByBarcode(code)
    if (product) add(product, qty)
    else setNotice({ tone: "error", text: `Nothing found for "${code}"` })
  }, [add])

  /** Saves first, then prints: a printer fault never loses a bill. */
  const checkout = useCallback(
    async (payments: Payment[]) => {
      if (!settings) return
      const input = { lines: lines.map((l) => ({ productId: l.product.id, qty: l.qty })), payments }
      const sale = await pos.saveSale(input)
      const data = { invoiceNo: sale.invoiceNo, createdAt: new Date(sale.createdAt), lines, totals: sale.totals, payments }
      const bytes = buildReceipt(data, settings.store, settings.printer, rasterizeText)
      setReceipt(bytes)
      setLastSale({ invoiceNo: sale.invoiceNo, payablePaise: sale.totals.payablePaise, payments })
      clear()
      setNotice({ tone: "info", text: `Bill ${sale.invoiceNo} saved` })
      // the drawer opens only when cash went in; the kept copy (for reprints) never opens it
      await print(payments.some((p) => p.method === "cash") ? withDrawerKick(bytes) : bytes)
    },
    [lines, settings, print, clear],
  )

  /** A printout that isn't a sale (the settings test page) */
  const showPrintout = useCallback((bytes: Uint8Array) => {
    setReceipt(bytes)
    setLastSale(null)
  }, [])

  return { ...cart, add, totals, notice, receipt, lastSale, scan, checkout, print, showPrintout }
}

/** Prints, turning a printer fault into a notice: the bill is already saved by then. */
function usePrint(setNotice: (notice: Notice) => void) {
  return useCallback(
    async (bytes: Uint8Array) => {
      try {
        await pos.print(bytes)
      } catch (err) {
        setNotice({ tone: "error", text: `Not printed: ${ipcErrorMessage(err)}. Bill is saved; use Reprint when the printer is back.` })
      }
    },
    [setNotice],
  )
}
