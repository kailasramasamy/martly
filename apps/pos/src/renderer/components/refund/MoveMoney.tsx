import { formatRupees } from "../../../shared/billing"
import type { Approval } from "../../hooks/useApproval"
import { useScanGuard } from "../../hooks/useScanGuard"

interface Props {
  approval: Approval
  instruction: string
  paise: number
  note: string
  doneLabel: string
  notDoneLabel: string
  onDone: () => void
  onNotDone: () => void
}

/** The PIN and bill are fine, so now the money moves by hand, and then the cashier confirms. */
export function MoveMoney({ approval: { busy, error }, instruction, paise, note, doneLabel, notDoneLabel, onDone, onNotDone }: Props) {
  useScanGuard(true, () => undefined)
  return (
    <div className="space-y-6 p-8" onKeyDown={(e) => {
        // the Enter that confirmed the PIN may still be held down
        if (e.key === "Enter" && e.repeat) e.preventDefault()
        if (e.key !== "Escape") return
        e.preventDefault()
        onNotDone()
      }}>
      <div className="rounded-xl bg-amber-50 p-6 text-center text-amber-900">
        <div className="text-lg">{instruction}</div>
        <div className="text-5xl font-bold tabular-nums">₹{formatRupees(paise)}</div>
      </div>
      <p className="text-center text-slate-600">{note}</p>
      {error && <p className="text-center text-red-600">{error}</p>}
      <div className="flex gap-3">
        <button tabIndex={-1} onClick={onNotDone} className="flex-1 rounded-xl border border-slate-300 py-3 hover:bg-slate-50">{notDoneLabel} (Esc)</button>
        <button autoFocus onClick={onDone} className="flex-1 rounded-xl bg-brand py-3 text-lg font-bold text-white hover:bg-brand-dark">{busy ? "Saving…" : `${doneLabel} (Enter)`}</button>
      </div>
    </div>
  )
}
