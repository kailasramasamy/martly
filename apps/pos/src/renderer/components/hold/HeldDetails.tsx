import { formatRupees } from "../../../shared/billing"
import type { BillTotals, HeldBill } from "../../../shared/types"
import { missedText, type MissedScan } from "../../../shared/unlisted"
import { amountPaise, qtyText, rateText } from "../../../shared/weight"
import type { usePanes } from "../../hooks/usePanes"
import { ItemsHeading } from "../ItemsHeading"

interface Props {
  bill: HeldBill
  onScreen: BillTotals
  missedOnScreen: MissedScan[]
  panes: ReturnType<typeof usePanes>
  onResume: () => void
}

/** The chosen held bill's items, and the one thing to do with it. */
export function HeldDetails({ bill, onScreen, missedOnScreen, panes, onResume }: Props) {
  const swaps = onScreen.itemCount > 0 || missedOnScreen.length > 0
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <ItemsHeading count={bill.itemCount} active={panes.itemsActive} onClick={panes.toggle} />
      <div key={bill.id} ref={panes.itemsRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-2">
        <table className="w-full text-left">
          <tbody>
            {bill.lines.map((line) => (
              <tr key={line.productId} className="border-b border-slate-100 align-top">
                <td className="py-2 pr-3 font-medium">{line.name}</td>
                <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums text-slate-500">{qtyText(line, line.qty)} × {rateText(line)}</td>
                <td className="py-2 text-right font-medium tabular-nums">{formatRupees(amountPaise(line, line.qty))}</td>
              </tr>
            ))}
            {bill.missed.map((m) => (
              <tr key={m.barcode} className="border-b border-slate-100 text-red-600">
                <td className="py-2 pr-3 font-medium" colSpan={2}>Not billed: {m.barcode}</td>
                <td className="py-2 text-right tabular-nums">× {m.qty}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="space-y-3 border-t border-slate-200 px-5 py-4">
        <div className="flex justify-between text-xl font-bold">
          <span>Total</span>
          <span className="tabular-nums">₹{formatRupees(bill.payablePaise)}</span>
        </div>
        {swaps && (
          <p className="text-sm text-slate-500">
            The bill on screen ({onScreen.itemCount} {onScreen.itemCount === 1 ? "item" : "items"}, ₹{formatRupees(onScreen.payablePaise)}{missedOnScreen.length > 0 && `, ${missedText(missedOnScreen)}`}) will go on hold.
          </p>
        )}
        <button onClick={onResume} className="w-full rounded-xl bg-brand py-3 text-lg font-bold text-white hover:bg-brand-dark">
          {swaps ? "Swap bills (Enter)" : "Bring back (Enter)"}
        </button>
      </div>
    </div>
  )
}
