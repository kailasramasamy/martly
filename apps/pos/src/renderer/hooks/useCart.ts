import { useCallback, useState } from "react"
import { addToCart, setLineQty } from "../../shared/billing"
import { MAX_QTY } from "../../shared/cartKeys"
import type { CartLine, Product } from "../../shared/types"

const clampQty = (qty: number) => Math.min(MAX_QTY, qty)

/**
 * Cart lines plus two pointers: the last item added (shown in the "just scanned" strip)
 * and the highlighted line that keyboard keys act on. The highlight follows each new scan.
 */
export function useCart() {
  const [lines, setLines] = useState<CartLine[]>([])
  const [lastAddedId, setLastAddedId] = useState<string | null>(null)
  const [highlightId, setHighlightId] = useState<string | null>(null)

  const add = useCallback((product: Product, qty = 1) => {
    setLastAddedId(product.id)
    setHighlightId(product.id)
    setLines((current) => {
      const existing = current.find((l) => l.product.id === product.id)?.qty ?? 0
      return addToCart(current, product, clampQty(existing + qty) - existing)
    })
  }, [])

  const setQty = useCallback((productId: string, qty: number) => {
    setLines((current) => setLineQty(current, productId, clampQty(qty)))
  }, [])

  const changeQty = useCallback((productId: string, delta: number) => {
    setLines((current) => {
      const qty = current.find((l) => l.product.id === productId)?.qty ?? 0
      return setLineQty(current, productId, clampQty(qty + delta))
    })
  }, [])

  const clear = useCallback(() => setLines([]), [])

  // a removed highlight falls back to the last line
  const found = lines.findIndex((l) => l.product.id === highlightId)
  const highlighted = found >= 0 ? found : lines.length - 1

  return {
    lines,
    add,
    setQty,
    changeQty,
    clear,
    highlighted,
    highlightedLine: lines[highlighted] as CartLine | undefined,
    lastAdded: lines.find((l) => l.product.id === lastAddedId),
    highlight: (index: number) => setHighlightId(lines[index]?.product.id ?? null),
    resetHighlight: () => setHighlightId(lastAddedId),
  }
}
