import type { RefObject } from "react"
import type { PrinterConfig, Product } from "../../shared/types"
import type { useBilling } from "../hooks/useBilling"
import { useScanBox } from "../hooks/useScanBox"
import type { Dialog } from "../lib/dialog"
import { CartTable } from "./CartTable"
import { LastScanned } from "./LastScanned"
import { ReceiptPreview } from "./ReceiptPreview"
import { ScanInput } from "./ScanInput"
import { TotalsPanel } from "./TotalsPanel"

interface Props {
  billing: ReturnType<typeof useBilling>
  printer: PrinterConfig
  scanRef: RefObject<HTMLInputElement | null>
  setDialog: (dialog: Dialog) => void
}

/** The billing area: scan box and cart on the left, totals and last receipt on the right. */
export function Workspace({ billing, printer, scanRef, setDialog }: Props) {
  const zoom = (product: Product) => setDialog({ kind: "zoom", product })
  const setHighlightedQty = (qty: number) => billing.highlightedLine && billing.setQty(billing.highlightedLine.product.id, qty)
  const box = useScanBox({ onBarcode: billing.scan, onPick: billing.add, onSetQty: setHighlightedQty })
  return (
    // clicks keep focus in the barcode box (except on text fields), so typing and scanning work straight after the mouse
    <main className="flex min-h-0 flex-1 gap-4 p-4" onMouseDown={(e) => e.target instanceof HTMLInputElement || e.preventDefault()}>
      <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl bg-white shadow-sm">
        <ScanInput ref={scanRef} box={box} hasHighlight={billing.highlightedLine !== undefined} />
        <LastScanned line={billing.lastAdded} onZoom={zoom} />
        <CartTable lines={billing.lines} highlighted={billing.highlighted} pendingQty={box.pendingQty} onChangeQty={billing.changeQty} onZoom={zoom} />
      </section>
      <aside className="flex w-[420px] flex-col gap-4 overflow-y-auto">
        <TotalsPanel totals={billing.totals} onPay={() => setDialog({ kind: "pay" })} onClear={() => setDialog({ kind: "clear" })} />
        {billing.receipt && <LastReceipt bytes={billing.receipt} printer={printer} onReprint={billing.print} />}
      </aside>
    </main>
  )
}

function LastReceipt({ bytes, printer, onReprint }: { bytes: Uint8Array; printer: PrinterConfig; onReprint: (b: Uint8Array) => Promise<void> }) {
  return (
    <>
      <button onClick={() => void onReprint(bytes)} className="rounded-xl border border-slate-300 bg-white py-2 font-medium hover:bg-slate-50">
        Reprint last bill (F10)
      </button>
      <ReceiptPreview bytes={bytes} printer={printer} />
    </>
  )
}
