import { formatRupees } from "../../../shared/billing"
import { METHOD_LABEL } from "../../../shared/payments"
import { undoableReturn, type Refund } from "../../../shared/refunds"
import type { SavedBill } from "../../../shared/types"

interface Props {
  bill: SavedBill
  onPrint: (refund: Refund) => void
  onUndo: () => void
}

const button = "rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"

/** Money given back on this bill. F9 prints the latest slip, F4 undoes today's latest return; the others have a button. */
export function RefundList({ bill, onPrint, onUndo }: Props) {
  const undoable = undoableReturn(bill)
  return (
    <ul className="my-3 space-y-2">
      {bill.refunds.map((refund, i) => (
        <li key={refund.id} className={`flex items-center gap-3 rounded-xl px-4 py-2.5 ${refund.undo ? "bg-slate-100 text-slate-500" : "bg-red-50 text-red-900"}`}>
          <RefundText refund={refund} />
          <span className={`font-semibold tabular-nums ${refund.undo ? "line-through" : ""}`}>−₹{formatRupees(refund.totals.payablePaise)}</span>
          {refund === undoable && <button tabIndex={-1} onClick={onUndo} className={button}>Undo (F4)</button>}
          <button tabIndex={-1} onClick={() => onPrint(refund)} className={button}>Print{i === bill.refunds.length - 1 && " (F9)"}</button>
        </li>
      ))}
    </ul>
  )
}

function RefundText({ refund }: { refund: Refund }) {
  const { createdAt, reason, method, printed, by, approvedBy } = refund.undo ?? refund
  const title = !refund.number ? "Bill cancelled" : refund.undo ? `Return undone · ${refund.number} cancelled` : `Returned · ${refund.number}`
  return (
    <div className="min-w-0 flex-1">
      <div className="font-semibold">{title}</div>
      <div className="text-sm">
        {new Date(createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} · {reason} · {METHOD_LABEL[method]}{by && ` · ${by}`}{approvedBy && `, approved by ${approvedBy}`}
        {!printed && <b> · Not printed</b>}
      </div>
    </div>
  )
}
