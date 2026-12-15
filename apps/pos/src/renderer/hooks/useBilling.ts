import { useCallback, useMemo, useState } from "react"
import { billTotals } from "../../shared/billing"
import { buildReceipt } from "../../shared/receipt"
import type { PosSettings, Product } from "../../shared/types"
import { ipcErrorMessage } from "../../shared/errors"
import { pos } from "../lib/api"
import { rasterizeText } from "../lib/raster"
import { useCart } from "./useCart"

/** What the cashier needs right after a sale: which bill, and the change to hand back */
export interface LastSale {
  invoiceNo: string
  payablePaise: number
  tenderedPaise: number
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
    async (tenderedPaise: number) => {
      if (!settings) return
      const input = { lines: lines.map((l) => ({ productId: l.product.id, qty: l.qty })), tenderedPaise }
      const sale = await pos.saveSale(input)
      const data = { invoiceNo: sale.invoiceNo, createdAt: new Date(sale.createdAt), lines, totals: sale.totals, tenderedPaise }
      const bytes = buildReceipt(data, settings.store, settings.printer, rasterizeText)
      setReceipt(bytes)
      setLastSale({ invoiceNo: sale.invoiceNo, payablePaise: sale.totals.payablePaise, tenderedPaise })
      clear()
      setNotice({ tone: "info", text: `Bill ${sale.invoiceNo} saved` })
      await print(bytes)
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
