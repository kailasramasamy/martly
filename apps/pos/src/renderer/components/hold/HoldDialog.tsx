import { useState } from "react"
import { formatRupees } from "../../../shared/billing"
import type { BillTotals } from "../../../shared/types"
import { missedText, type MissedScan } from "../../../shared/unlisted"
import { useScanGuard } from "../../hooks/useScanGuard"
import { keepFocus } from "../../lib/focus"

interface Props {
  totals: BillTotals
  missed: MissedScan[]
  initialNote: string
  onHold: (note: string) => Promise<void>
  onClose: () => void
}

/** Puts the bill aside (F3), with an optional note to recognise the customer by. */
export function HoldDialog({ totals, missed, initialNote, onHold, onClose }: Props) {
  const [note, setNote] = useState(initialNote)
  // a scan types its digits into the note before it's recognised; take just those out again
  useScanGuard(true, (code) => setNote((typed) => (typed.endsWith(code) ? typed.slice(0, -code.length) : typed)))
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-slate-900/50" onMouseDown={keepFocus} onKeyDown={(e) => {
        if (e.key !== "Escape") return
        e.preventDefault() // handled here; the cart must not act on it too
        onClose()
      }}>
      <form className="w-[460px] space-y-4 rounded-2xl bg-white p-6 shadow-xl" onSubmit={(e) => {
          e.preventDefault()
          void onHold(note).then(onClose)
        }}>
        <h2 className="text-xl font-semibold">Hold this bill?</h2>
        <p className="text-slate-600">{totals.itemCount} {totals.itemCount === 1 ? "item" : "items"} · ₹{formatRupees(totals.payablePaise)}{missed.length > 0 && <b className="text-red-600"> · {missedText(missed)}</b>}</p>
        <input autoFocus value={note} maxLength={60} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional): name, phone, blue shirt…"
          className="w-full rounded-xl border-2 border-slate-200 px-4 py-3 text-lg outline-none focus:border-brand" />
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="flex-1 rounded-xl border border-slate-300 py-3 font-medium hover:bg-slate-50">Cancel (Esc)</button>
          <button className="flex-1 rounded-xl bg-brand py-3 font-semibold text-white hover:bg-brand-dark">Hold (Enter)</button>
        </div>
      </form>
    </div>
  )
}
