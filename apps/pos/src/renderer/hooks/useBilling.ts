import { useCallback, useMemo, useState } from "react"
import { addToCart, billTotals } from "../../shared/billing"
import { buildReceipt } from "../../shared/receipt"
import type { CartLine, PosSettings, Product } from "../../shared/types"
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
  const [lastAddedId, setLastAddedId] = useState<string | null>(null)
  const totals = useMemo(() => billTotals(lines), [lines])
  const print = usePrint(setNotice)

  const add = useCallback((product: Product) => {
    setNotice(null)
    setLastAddedId(product.id)
    setLines((current) => addToCart(current, product))
  }, [])

  const scan = useCallback(async (barcode: string) => {
    const code = barcode.trim()
    const product = await pos.findByBarcode(code)
    if (product) add(product)
    else setNotice({ tone: "error", text: `Nothing found for "${code}"` })
  }, [add])

  const changeQty = useCallback((productId: string, delta: number) => {
    setLines((current) =>
      current
        .map((l) => (l.product.id === productId ? { ...l, qty: l.qty + delta } : l))
        .filter((l) => l.qty > 0),
    )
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

  const lastAdded = lines.find((l) => l.product.id === lastAddedId)

  return { lines, lastAdded, totals, notice, receipt, scan, add, changeQty, checkout, print, setReceipt, clear: () => setLines([]) }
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
