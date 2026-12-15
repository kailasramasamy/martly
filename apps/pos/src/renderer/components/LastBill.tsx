import { formatRupees } from "../../shared/billing"
import { METHOD_LABEL, settle } from "../../shared/payments"
import type { PrinterConfig } from "../../shared/types"
import type { LastSale } from "../hooks/useBilling"
import { ReceiptPreview } from "./ReceiptPreview"

interface Props {
  sale: LastSale | null
  /** Null when the receipt could not be made */
  receipt: Uint8Array | null
  printer: PrinterConfig
  onReprint: () => void
}

/**
 * Shown only while the cart is empty, between sales: the bill just saved and the change to hand back.
 * The receipt image appears only with the preview printer, which stands in for a real one.
 */
export function LastBill({ sale, receipt, printer, onReprint }: Props) {
  return (
    <>
      {sale && (
        <div className="space-y-1.5 rounded-2xl bg-white p-5 shadow-sm">
          <div className="text-sm text-slate-500">Last bill · {sale.invoiceNo}</div>
          <Row label="Total" paise={sale.payablePaise} />
          {sale.payments.map((p, i) => <Row key={i} label={METHOD_LABEL[p.method]} paise={p.amountPaise} />)}
          {sale.payments.some((p) => p.method === "cash") && (
            <div className="flex items-baseline justify-between rounded-xl bg-emerald-50 px-3 py-2 text-lg">
              <span>Change</span>
              <span className="text-2xl font-bold tabular-nums">₹{formatRupees(settle(sale.payablePaise, sale.payments).changePaise)}</span>
            </div>
          )}
        </div>
      )}
      {receipt && <button onClick={onReprint} className="rounded-xl border border-slate-300 bg-white py-2 font-medium hover:bg-slate-50">
        {sale ? "Reprint last bill (F10)" : "Print again (F10)"}
      </button>}
      {receipt && printer.transport === "preview" && <ReceiptPreview bytes={receipt} printer={printer} />}
    </>
  )
}

function Row({ label, paise }: { label: string; paise: number }) {
  return (
    <div className="flex justify-between text-slate-600">
      <span>{label}</span>
      <span className="tabular-nums">₹{formatRupees(paise)}</span>
    </div>
  )
}
