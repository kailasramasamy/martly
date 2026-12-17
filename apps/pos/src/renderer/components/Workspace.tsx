import { useEffect, type RefObject } from "react"
import type { PrinterConfig, Product } from "../../shared/types"
import type { useBilling } from "../hooks/useBilling"
import { useScanBox } from "../hooks/useScanBox"
import type { Dialog } from "../lib/dialog"
import { keepFocus } from "../lib/focus"
import { CartTable } from "./CartTable"
import { LastBill } from "./LastBill"
import { LastScanned } from "./LastScanned"
import { ScanInput } from "./ScanInput"
import { TotalsPanel } from "./TotalsPanel"

interface Props {
  billing: ReturnType<typeof useBilling>
  printer: PrinterConfig
  scanRef: RefObject<HTMLInputElement | null>
  setDialog: (dialog: Dialog) => void
  onPay: () => void
  onHold: () => void
  onBillMissed: (barcode: string) => void
  /** A dialog is open: nothing behind it may take keys or scans */
  blocked: boolean
}

/** The billing area: scan box and cart on the left, totals and last receipt on the right. */
export function Workspace({ billing, printer, scanRef, setDialog, onPay, onHold, onBillMissed, blocked }: Props) {
  const zoom = (product: Product) => setDialog({ kind: "zoom", product })
  const { highlightedLine: line, highlightedMissed: missed } = billing
  /** Enter in the empty box: what the highlighted row needs typed */
  const openHighlighted = () => {
    if (missed) onBillMissed(missed.barcode)
    else if (line?.product.byWeight) billing.changeQty(line.product, 0)
  }
  /** Taking the last one off is a removal, so it asks first */
  const changeMissed = (barcode: string, delta: number) => {
    const qty = billing.missed.find((m) => m.barcode === barcode)?.qty ?? 0
    if (qty + delta > 0) billing.changeMissed(barcode, delta)
    else setDialog({ kind: "removeMissed", barcode })
  }
  const box = useScanBox({ onBarcode: billing.scan, onPick: billing.add, onSetQty: billing.setTyped, onEnter: openHighlighted })
  // "6*" or a search left in the box must not act on the next customer's first item, nor bill at a price that has changed
  const { setValue: setBoxText } = box
  useEffect(() => setBoxText(""), [billing.billTurn, billing.priceTurn, setBoxText])
  return (
    // clicks keep focus in the barcode box (except on text fields), so typing and scanning work straight after the mouse
    <main className="flex min-h-0 flex-1 gap-4 p-4" inert={blocked} onMouseDown={keepFocus}>
      <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl bg-white shadow-sm">
        <ScanInput ref={scanRef} box={box} hasHighlight={billing.highlighted >= 0} />
        <LastScanned line={billing.lastAdded} onZoom={zoom} />
        <CartTable lines={billing.lines} missed={billing.missed} highlighted={billing.highlighted} pendingQty={box.pendingQty} onChangeQty={billing.changeQty} onZoom={zoom} onChangeMissed={changeMissed} onBillMissed={onBillMissed} />
      </section>
      <aside className="flex w-[420px] flex-col gap-4 overflow-y-auto">
        <TotalsPanel totals={billing.totals} savedPaise={billing.savedPaise} missed={billing.missed} onPay={onPay} onHold={onHold} onClear={() => setDialog({ kind: "clear" })} />
        {/* the previous bill goes away as soon as the next one starts, so it can't be mistaken for it */}
        {(billing.lastPrintout || billing.lastSale) && billing.isEmpty && (
          <LastBill sale={billing.lastSale} receipt={billing.lastPrintout?.bytes ?? null} printer={printer} onReprint={billing.reprint} />
        )}
      </aside>
    </main>
  )
}
