import { formatRupees } from "../../../shared/billing"
import { METHOD_LABEL, type Payment } from "../../../shared/payments"

/** Parts already taken in a split payment, each removable, and what is still due. */
export function PaidParts({ parts, duePaise, onRemove }: { parts: Payment[]; duePaise: number; onRemove: (index: number) => void }) {
  if (parts.length === 0) return null
  return (
    <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-lg">
      {parts.map((p, i) => (
        <li key={i} className="flex items-center justify-between px-4 py-2">
          <span>{METHOD_LABEL[p.method]}{p.reference && <span className="text-slate-400"> · {p.reference}</span>}</span>
          <span className="flex items-center gap-3 tabular-nums">
            ₹{formatRupees(p.amountPaise)}
            <button type="button" tabIndex={-1} onClick={() => onRemove(i)} aria-label="Remove this part" className="rounded px-2 text-slate-400 hover:bg-red-50 hover:text-red-600">
              ✕
            </button>
          </span>
        </li>
      ))}
      <li className="flex justify-between bg-amber-50 px-4 py-2 font-semibold">
        <span>Still due</span>
        <span className="tabular-nums">₹{formatRupees(duePaise)}</span>
      </li>
    </ul>
  )
}
