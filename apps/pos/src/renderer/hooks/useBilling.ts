import { useCallback, useMemo, useState } from "react"
import { addToCart, billTotals } from "../../shared/billing"
import { buildReceipt } from "../../shared/receipt"
import type { CartLine, PosSettings } from "../../shared/types"
import { ipcErrorMessage } from "../../shared/errors"
import { pos } from "../lib/api"
import { rasterizeText } from "../lib/raster"

export interface Notice {
  tone: "info" | "error"
  text: string
}

export function useBilling(settings: PosSettings | null) {
  const [lines, setLines] = useState<CartLine[]>([])
  const [notice, setNotice] = useState<Notice | null>(null)
  const [receipt, setReceipt] = useState<Uint8Array | null>(null)
  const totals = useMemo(() => billTotals(lines), [lines])

  const scan = useCallback(async (barcode: string) => {
    const product = await pos.findByBarcode(barcode.trim())
    if (!product) {
      setNotice({ tone: "error", text: `No product with barcode ${barcode}` })
      return
    }
    setNotice(null)
    setLines((current) => addToCart(current, product))
  }, [])

  const changeQty = useCallback((productId: string, delta: number) => {
    setLines((current) =>
      current
        .map((l) => (l.product.id === productId ? { ...l, qty: l.qty + delta } : l))
        .filter((l) => l.qty > 0),
    )
  }, [])

  const print = useCallback(async (bytes: Uint8Array) => {
    try {
      await pos.print(bytes)
    } catch (err) {
      setNotice({ tone: "error", text: `Not printed: ${ipcErrorMessage(err)}. Bill is saved; use Reprint when the printer is back.` })
    }
  }, [])

  /** Saves first, then prints: a printer fault never loses a bill. */
  const checkout = useCallback(
    async (tenderedPaise: number) => {
      if (!settings) return
      const input = { lines: lines.map((l) => ({ productId: l.product.id, qty: l.qty })), tenderedPaise }
      const sale = await pos.saveSale(input)
      const data = { invoiceNo: sale.invoiceNo, createdAt: new Date(sale.createdAt), lines, totals: sale.totals, tenderedPaise }
      const bytes = buildReceipt(data, settings.store, settings.printer, rasterizeText)
      setReceipt(bytes)
      setLines([])
      setNotice({ tone: "info", text: `Bill ${sale.invoiceNo} saved` })
      await print(bytes)
    },
    [lines, settings, print],
  )

  return { lines, totals, notice, receipt, scan, changeQty, checkout, print, setReceipt, clear: () => setLines([]) }
}
