import type { RefObject } from "react"
import type { PrinterConfig } from "../../shared/types"
import type { useBilling } from "../hooks/useBilling"
import { CartTable } from "./CartTable"
import { LastScanned } from "./LastScanned"
import { ReceiptPreview } from "./ReceiptPreview"
import { ScanInput } from "./ScanInput"
import { TotalsPanel } from "./TotalsPanel"

interface Props {
  billing: ReturnType<typeof useBilling>
  printer: PrinterConfig
  scanRef: RefObject<HTMLInputElement | null>
  onPay: () => void
}

/** The billing area: scan box and cart on the left, totals and last receipt on the right. */
export function Workspace({ billing, printer, scanRef, onPay }: Props) {
  return (
    <main className="flex min-h-0 flex-1 gap-4 p-4">
      <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl bg-white shadow-sm">
        <ScanInput ref={scanRef} onBarcode={billing.scan} onPick={billing.add} />
        <LastScanned line={billing.lastAdded} />
        <CartTable lines={billing.lines} onChangeQty={billing.changeQty} />
      </section>
      <aside className="flex w-[420px] flex-col gap-4 overflow-y-auto">
        <TotalsPanel totals={billing.totals} onPay={onPay} onClear={billing.clear} />
        {billing.receipt && <LastReceipt bytes={billing.receipt} printer={printer} onReprint={billing.print} />}
      </aside>
    </main>
  )
}

function LastReceipt({ bytes, printer, onReprint }: { bytes: Uint8Array; printer: PrinterConfig; onReprint: (b: Uint8Array) => Promise<void> }) {
  return (
    <>
      <button onClick={() => void onReprint(bytes)} className="rounded-xl border border-slate-300 bg-white py-2 font-medium hover:bg-slate-50">
        Reprint last bill
      </button>
      <ReceiptPreview bytes={bytes} printer={printer} />
    </>
  )
}
