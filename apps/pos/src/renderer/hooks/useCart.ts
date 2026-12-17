import { useCallback, useState } from "react"
import { addToCart, setLineQty } from "../../shared/billing"
import { MAX_QTY } from "../../shared/cartKeys"
import { withDiscount, type Discount } from "../../shared/discounts"
import type { CartLine, Product } from "../../shared/types"
import { addMissed, setMissedQty, type MissedScan } from "../../shared/unlisted"

const missedRow = (barcode: string) => `missed:${barcode}`

/**
 * The bill on screen: its lines, then the scans that found no item, which wait there in red.
 * Plus two pointers: the last item added (shown in the "just scanned" strip) and the highlighted
 * row that keyboard keys act on. The highlight follows each new scan.
 */
export function useCart() {
  const [lines, setLines] = useState<CartLine[]>([])
  const [lastAddedId, setLastAddedId] = useState<string | null>(null)
  /** Goes up whenever another bill takes the screen */
  const [billTurn, setBillTurn] = useState(0)
  const missedScans = useMissedScans()
  const { missed, setMissed } = missedScans
  const rows = [...lines.map((l) => l.product.id), ...missed.map((m) => missedRow(m.barcode))]
  const { highlighted, target, dropTarget } = useHighlight(rows)

  const add = useCallback((product: Product, qty = 1) => {
    setLastAddedId(product.id)
    target(product.id)
    setLines((current) => addToCart(current, product, qty))
  }, [target])
  const setQty = useCallback((productId: string, qty: number) => setLines((current) => setLineQty(current, productId, qty)), [])
  /** The item's own discount; none takes it away */
  const setDiscount = useCallback((productId: string, discount: Discount | null) => setLines((current) => withDiscount(current, productId, discount)), [])
  const changeQty = useCallback((productId: string, delta: number) => {
    setLines((current) => setLineQty(current, productId, (current.find((l) => l.product.id === productId)?.qty ?? 0) + delta))
  }, [])
  const miss = useCallback((barcode: string, qty: number) => {
    target(missedRow(barcode))
    setMissed((current) => addMissed(current, barcode, qty))
  }, [target, setMissed])

  /** Brings a saved bill back; anything scanned in the meantime joins it */
  const restore = useCallback((saved: CartLine[], savedMissed: MissedScan[]) => {
    setLines((current) => current.reduce((all, l) => addToCart(all, l.product, l.qty), saved))
    setMissed((current) => current.reduce((all, m) => addMissed(all, m.barcode, m.qty), savedMissed))
    setLastAddedId(null)
    target(null)
    setBillTurn((turn) => turn + 1)
  }, [target, setMissed])
  const clear = useCallback(() => {
    setLines([])
    setMissed([])
    setBillTurn((turn) => turn + 1)
  }, [setMissed])

  return {
    lines, missed, isEmpty: rows.length === 0, rowCount: rows.length, billTurn, add, setQty, setDiscount, changeQty, miss, changeMissed: missedScans.change, setMissed: missedScans.set, clear, restore, dropTarget, highlighted,
    highlightedLine: lines[highlighted] as CartLine | undefined,
    highlightedMissed: missed[highlighted - lines.length] as MissedScan | undefined,
    lastAdded: lines.find((l) => l.product.id === lastAddedId),
    highlight: (index: number) => target(rows[index] ?? null),
    resetHighlight: () => target(lastAddedId),
  }
}

function useMissedScans() {
  const [missed, setMissed] = useState<MissedScan[]>([])
  const set = useCallback((barcode: string, qty: number) => setMissed((current) => setMissedQty(current, barcode, qty)), [])
  const change = useCallback((barcode: string, delta: number) => {
    setMissed((current) => setMissedQty(current, barcode, Math.min(MAX_QTY, (current.find((m) => m.barcode === barcode)?.qty ?? 0) + delta)))
  }, [])
  return { missed, setMissed, set, change }
}

/** The row keys act on; one that was removed falls back to the last row. */
function useHighlight(rows: string[]) {
  const [row, setRow] = useState<string | null>(null)
  /** After a search that found nothing no row is highlighted, until the next scan or a key chooses one */
  const [noTarget, setNoTarget] = useState(false)
  const target = useCallback((next: string | null) => {
    setRow(next)
    setNoTarget(false)
  }, [])
  const dropTarget = useCallback(() => setNoTarget(true), [])
  const found = row === null ? -1 : rows.indexOf(row)
  return { highlighted: noTarget ? -1 : found >= 0 ? found : rows.length - 1, target, dropTarget }
}
