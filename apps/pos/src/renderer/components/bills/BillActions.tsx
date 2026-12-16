import { refundProblem, type RefundKind } from "../../../shared/refunds"
import type { SavedBill } from "../../../shared/types"

interface Props {
  bill: SavedBill
  ready: boolean
  onPrint: () => void
  onRefund: (kind: RefundKind) => void
}

/** What can be done with the bill: print, return items, cancel. Says why when one of them isn't possible. */
export function BillActions({ bill, ready, onPrint, onRefund }: Props) {
  const noReturn = refundProblem(bill, "return")
  const noCancel = refundProblem(bill, "cancel")
  const refund = (kind: RefundKind, label: string, problem: string | null) => (
    <button tabIndex={-1} disabled={!ready || problem !== null} onClick={() => onRefund(kind)}
      className="flex-1 rounded-xl border border-slate-300 py-2.5 font-medium hover:bg-slate-50 disabled:text-slate-300">
      {label}
    </button>
  )
  return (
    <div className="mt-2 space-y-2">
      <button tabIndex={-1} disabled={!ready} onClick={onPrint} className="w-full rounded-xl bg-brand py-3 text-lg font-bold text-white hover:bg-brand-dark disabled:bg-slate-300">
        {!ready ? "Searching…" : bill.printed ? "Print duplicate (F10)" : "Print (F10)"}
      </button>
      <div className="flex gap-2">
        {refund("return", "Return items (F6)", noReturn)}
        {refund("cancel", "Cancel bill (F3)", noCancel)}
      </div>
      {(noReturn ?? noCancel) && <p className="text-center text-sm text-slate-500">{noReturn ?? noCancel}</p>}
    </div>
  )
}
