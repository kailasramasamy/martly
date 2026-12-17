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
  // the item explorer looks scans up itself, Past bills uses them for returned items, and Item checks for barcodes
  useScanGuard(!idle && dialog.kind !== "items" && dialog.kind !== "bills" && dialog.kind !== "itemChecks", billing.refuseScan)
  useTypeToFocus(scanRef, idle)
  useHotkeys({
    F1: () => idle && setDialog({ kind: "help" }),
    F2: () => idle && setDialog({ kind: "customers" }),
    F3: () => idle && !billing.isEmpty && onHold(),
    F4: () => idle && onHeld(),
    F5: () => idle && setDialog({ kind: "items" }),
    F6: () => idle && setDialog({ kind: "cash" }),
    F7: () => idle && onSwitch(),
    F8: () => idle && setDialog({ kind: "bills" }),
    F9: () => idle && !billing.isEmpty && setDialog({ kind: "clear" }),
    F10: () => idle && billing.reprint(),
    F11: () => idle && onSettings(),
    F12: () => idle && !billing.isEmpty && onPay(),
  })
  useCartKeys(scanRef, {
    enabled: idle,
    highlighted: billing.highlighted,
    count: billing.rowCount,
    onAction: (action: CartKeyAction) => {
      const { highlightedLine: line, highlightedMissed: missed } = billing
      const takesLast = action.type === "qty" && action.delta < 0 && (line ?? missed)?.qty === 1 && !line?.product.byWeight
      if (action.type === "move") billing.highlight(action.index)
      else if (action.type === "resetHighlight") billing.resetHighlight()
      // taking the last one off is a removal, so it asks first like Delete does
      else if (missed && (action.type === "remove" || takesLast)) setDialog({ kind: "removeMissed", barcode: missed.barcode })
      else if (missed && action.type === "qty") billing.changeMissed(missed.barcode, action.delta)
      else if (!line) return
      else if (action.type === "remove" || takesLast) setDialog({ kind: "remove", line })
      else if (action.type === "qty") billing.changeQty(line.product, action.delta)
      else if (action.type === "discount") setDialog({ kind: "discount", line })
      else setDialog({ kind: "zoom", product: line.product })
    },
  })
}
