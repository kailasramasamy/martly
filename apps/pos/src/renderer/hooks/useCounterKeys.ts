import type { RefObject } from "react"
import type { CartKeyAction } from "../../shared/cartKeys"
import type { Dialog } from "../lib/dialog"
import type { useBilling } from "./useBilling"
import { useCartKeys } from "./useCartKeys"
import { useHotkeys } from "./useHotkeys"
import { useScanGuard } from "./useScanGuard"
import { useScanner } from "./useScanner"
import { useTypeToFocus } from "./useTypeToFocus"

interface Options {
  billing: ReturnType<typeof useBilling>
  dialog: Dialog
  setDialog: (dialog: Dialog) => void
  onPay: () => void
  onHold: () => void
  onHeld: () => void
  onSwitch: () => void
  onSettings: () => void
  scanRef: RefObject<HTMLInputElement | null>
}

/** Every keyboard path on the billing screen: scanner, F-keys and cart keys. */
export function useCounterKeys({ billing, dialog, setDialog, onPay, onHold, onHeld, onSwitch, onSettings, scanRef }: Options): void {
  const idle = dialog.kind === "none"
  useScanner(billing.scan, idle)
  // the item explorer looks scans up itself, and Past bills uses them for returned items
  useScanGuard(!idle && dialog.kind !== "items" && dialog.kind !== "bills", billing.refuseScan)
  useTypeToFocus(scanRef, idle)
  useHotkeys({
    F1: () => idle && setDialog({ kind: "help" }),
    F2: () => idle && scanRef.current?.focus(),
    F3: () => idle && billing.lines.length > 0 && onHold(),
    F4: () => idle && onHeld(),
    F5: () => idle && setDialog({ kind: "items" }),
    F6: () => idle && setDialog({ kind: "cash" }),
    F7: () => idle && onSwitch(),
    F8: () => idle && setDialog({ kind: "bills" }),
    F9: () => idle && billing.lines.length > 0 && setDialog({ kind: "clear" }),
    F10: () => idle && billing.reprint(),
    F11: () => idle && onSettings(),
    F12: () => idle && billing.totals.itemCount > 0 && onPay(),
  })
  useCartKeys(scanRef, {
    enabled: idle,
    highlighted: billing.highlighted,
    count: billing.lines.length,
    onAction: (action: CartKeyAction) => {
      const line = billing.highlightedLine
      if (action.type === "move") billing.highlight(action.index)
      else if (action.type === "resetHighlight") billing.resetHighlight()
      else if (!line) return
      // taking the last one off is a removal, so it asks first like Delete does
      else if (action.type === "remove" || (action.type === "qty" && action.delta < 0 && line.qty === 1)) setDialog({ kind: "remove", line })
      else if (action.type === "qty") billing.changeQty(line.product.id, action.delta)
      else setDialog({ kind: "zoom", product: line.product })
    },
  })
}
