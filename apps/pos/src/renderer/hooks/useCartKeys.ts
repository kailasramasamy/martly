import { useEffect, useRef, type RefObject } from "react"
import { cartKeyAction, type CartKeyAction } from "../../shared/cartKeys"

interface CartKeyState {
  enabled: boolean
  highlighted: number
  count: number
  onAction: (action: CartKeyAction) => void
}

/**
 * Cart keys (arrows, +/−, Delete, Space, Esc) that work while the barcode box keeps focus,
 * so the scanner never stops working. Keys the box or the search list used are skipped.
 */
export function useCartKeys(scanRef: RefObject<HTMLInputElement | null>, state: CartKeyState): void {
  const current = useRef(state)
  current.current = state

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { enabled, highlighted, count, onAction } = current.current
      if (!enabled || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return
      const box = scanRef.current
      // another text field (e.g. the simulator's) has the keys to itself
      if (e.target instanceof HTMLInputElement && e.target !== box) return
      const action = cartKeyAction(e.key, !box?.value, highlighted, count)
      if (!action) return
      e.preventDefault()
      onAction(action)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [scanRef])
}
