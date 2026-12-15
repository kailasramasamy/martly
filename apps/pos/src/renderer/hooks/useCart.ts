import { useCallback, useState } from "react"
import { addToCart, setLineQty } from "../../shared/billing"
import type { CartLine, Product } from "../../shared/types"

/**
 * Cart lines plus two pointers: the last item added (shown in the "just scanned" strip)
 * and the highlighted line that keyboard keys act on. The highlight follows each new scan.
 */
export function useCart() {
  const [lines, setLines] = useState<CartLine[]>([])
  const [lastAddedId, setLastAddedId] = useState<string | null>(null)
  const [highlightId, setHighlightId] = useState<string | null>(null)
  /** After a failed scan no line is highlighted, until the next scan or a key chooses one */
  const [noTarget, setNoTarget] = useState(false)
  const target = useCallback((productId: string | null) => {
    setHighlightId(productId)
    setNoTarget(false)
  }, [])

  const add = useCallback((product: Product, qty = 1) => {
    setLastAddedId(product.id)
    target(product.id)
    setLines((current) => addToCart(current, product, qty))
  }, [target])

  const setQty = useCallback((productId: string, qty: number) => {
    setLines((current) => setLineQty(current, productId, qty))
  }, [])

  const changeQty = useCallback((productId: string, delta: number) => {
    setLines((current) => {
      const qty = current.find((l) => l.product.id === productId)?.qty ?? 0
      return setLineQty(current, productId, qty + delta)
    })
  }, [])

  const clear = useCallback(() => setLines([]), [])
  const dropTarget = useCallback(() => setNoTarget(true), [])

  // a removed highlight falls back to the last line
  const found = lines.findIndex((l) => l.product.id === highlightId)
  const highlighted = noTarget ? -1 : found >= 0 ? found : lines.length - 1

  return {
    lines,
    add,
    setQty,
    changeQty,
    clear,
    dropTarget,
    highlighted,
    highlightedLine: lines[highlighted] as CartLine | undefined,
    lastAdded: lines.find((l) => l.product.id === lastAddedId),
    highlight: (index: number) => target(lines[index]?.product.id ?? null),
    resetHighlight: () => target(lastAddedId),
  }
}
