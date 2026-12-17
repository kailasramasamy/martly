import { useState } from "react"
import { formatRupees } from "../../../shared/billing"
import { differenceText, type CountResult as Result, type ShiftReport } from "../../../shared/cash"
import { useConfirmKeys } from "../../hooks/useConfirmKeys"
import { useScanGuard } from "../../hooks/useScanGuard"
import { PinBox } from "../PinBox"
import { plainButton, primaryButton } from "../Window"

const tone = (paise: number) => (paise === 0 ? "bg-emerald-50 text-emerald-900" : paise < 0 ? "bg-red-50 text-red-900" : "bg-amber-50 text-amber-900")

function Row({ label, paise }: { label: string; paise: number }) {
  return <div className="flex justify-between text-lg"><span className="text-slate-600">{label}</span><span className="font-semibold tabular-nums">₹{formatRupees(paise)}</span></div>
}

function Difference({ paise }: { paise: number }) {
  return <div data-difference className={`rounded-xl p-5 text-center text-4xl font-bold tabular-nums ${tone(paise)}`}>{differenceText(paise)}</div>
}

interface ResultProps {
  result: Result
  busy: boolean
  error: string | null
  onAgain: () => void
  onEnd: (pin: string) => Promise<boolean>
}

/** The count against what should be there. A large difference needs a manager's PIN; counting again is always possible. */
export function CountResult({ result, busy, error, onAgain, onEnd }: ResultProps) {
  const [pin, setPin] = useState("")
  useScanGuard(true, () => setPin(""))
  const onKeyDown = useConfirmKeys(onAgain)
  const end = async () => {
    if (!busy && (pin || !result.needsManager) && !(await onEnd(pin))) setPin("")
  }
  return (
    <form className="space-y-5 p-8" onKeyDown={onKeyDown} onSubmit={(e) => { e.preventDefault(); void end() }}>
      <Row label="Counted" paise={result.countedPaise} />
      <Row label="Should be there" paise={result.expectedPaise} />
      <Difference paise={result.differencePaise} />
      {result.needsManager && <PinBox autoFocus label="More than the allowed difference: manager's PIN to accept it" value={pin} onChange={setPin} />}
      {error && <p className="text-red-600">{error}</p>}
      <div className="flex gap-3">
        <button type="button" tabIndex={-1} onClick={onAgain} className={plainButton}>Count again (Esc)</button>
        <button autoFocus={!result.needsManager} disabled={busy || (result.needsManager && !pin)} className={`${primaryButton} flex-1`}>End the shift (Enter)</button>
      </div>
    </form>
  )
}

/** After closing: what to check against the bank app and the card machine. */
export function ShiftClosed({ report, onDone }: { report: ShiftReport; onDone: () => void }) {
  useScanGuard(true, () => undefined)
  const onKeyDown = useConfirmKeys(onDone)
  return (
    <div className="space-y-5 p-8" onKeyDown={onKeyDown}>
      <Difference paise={(report.countedPaise ?? 0) - report.expectedPaise} />
      <Row label="Cash counted" paise={report.countedPaise ?? 0} />
      <Row label="UPI received (check the bank app)" paise={report.sales.upi} />
      <Row label="Card received (check the card machine)" paise={report.sales.card} />
      {report.refunds.upi !== 0 && <Row label="UPI given back" paise={report.refunds.upi} />}
      {report.refunds.card !== 0 && <Row label="Card given back" paise={report.refunds.card} />}
      {report.drawerOpenings > 0 && <p className="text-slate-600">Drawer opened without a sale: {report.drawerOpenings}{report.changes.noSale > 0 && ` (${report.changes.noSale} with a reason)`}</p>}
      {report.billCount > 0 && <p className="text-slate-600">Bills with the customer's phone: {report.phoneBills} of {report.billCount}</p>}
      {report.changes.takenOff > 0 && <p className="text-slate-600">Items taken off bills: {report.changes.takenOff} (₹{formatRupees(report.changes.takenOffPaise)})</p>}
      {report.changes.cleared > 0 && <p className="text-slate-600">Bills cleared: {report.changes.cleared} (₹{formatRupees(report.changes.clearedPaise)})</p>}
      <p className="text-slate-600">The summary is printing. Keep it with the cash.</p>
      <button autoFocus onClick={onDone} className={`${primaryButton} w-full`}>Done (Enter)</button>
    </div>
  )
}
