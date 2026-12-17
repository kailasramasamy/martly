import { useEffect, useState } from "react"
import { formatRupees } from "../../../shared/billing"
import { MOVEMENT_LABEL, type CashMovement, type MovementKind, type Shift } from "../../../shared/cash"
import { useAttempt } from "../../hooks/useAttempt"
import { pos } from "../../lib/api"
import { Window } from "../Window"
import { CashMenu } from "./CashMenu"
import { MovementForm } from "./MovementForm"
import { NoSaleForm } from "./NoSaleForm"

interface Props {
  shift: Shift
  onMoved: (movement: CashMovement) => void
  onCount: () => void
  onPrintLast: () => void
  /** Cash slips that didn't print, or the latest one again */
  onPrintSlips: () => void
  /** Managers only */
  onSales: (() => void) | null
  /** Items billed at a typed price; managers only */
  onUnlisted: (() => void) | null
  /** Items to fix in Martly; managers only */
  onChecks: (() => void) | null
  /** What came off bills, and no-sale openings; managers only */
  onRecord: (() => void) | null
  /** Records it, then opens the drawer; a cashier gives a manager's PIN */
  onNoSale: (reason: string, pin: string) => Promise<void>
  isManager: boolean
  onClose: () => void
}

/** The cash drawer (F6): first what to do, so an amount is never typed into the wrong box, and the shift's list beside it. */
export function CashDialog({ shift, onMoved, onCount, onPrintLast, onPrintSlips, onSales, onUnlisted, onChecks, onRecord, onNoSale, isManager, onClose }: Props) {
  const [moving, setMoving] = useState<MovementKind | "no-sale" | null>(null)
  const [movements, setMovements] = useState<CashMovement[]>([])
  const { error, attempt } = useAttempt()
  useEffect(() => void attempt(async () => setMovements(await pos.cashMovements())), [])
  const back = () => setMoving(null)
  const moved = (movement: CashMovement) => {
    setMovements((all) => [...all, movement])
    onMoved(movement)
    back()
  }
  const choices = [
    { label: MOVEMENT_LABEL.in, run: () => setMoving("in") },
    { label: MOVEMENT_LABEL.out, run: () => setMoving("out") },
    { label: "Count cash and end the shift", run: onCount },
    { label: "Print the last shift's summary", run: onPrintLast },
    { label: "Open the drawer, no sale", run: () => setMoving("no-sale") },
    ...(onSales ? [{ label: "Sales: today, this week, any dates", run: onSales }] : []),
    ...(onUnlisted ? [{ label: "Items to add to the list", run: onUnlisted }] : []),
    ...(onChecks ? [{ label: "Item checks: prices changed, no GST…", run: onChecks }] : []),
    ...(onRecord ? [{ label: "Counter record: items taken off, no sale", run: onRecord }] : []),
  ]
  return (
    <Window title="Cash drawer and end of shift" width="w-[960px]" keys={moving ? { Escape: back } : { Escape: onClose, F10: onPrintSlips }}>
      <div className="flex min-h-0">
        {moving === "no-sale" ? <NoSaleForm needsManager={!isManager} onOpen={onNoSale} onDone={back} onBack={back} />
          : moving ? <MovementForm kind={moving} needsManager={shift.isCounted} onMoved={moved} onBack={back} />
          : <CashMenu choices={choices} error={error} onClose={onClose} />}
        <MovementList shift={shift} movements={movements} onPrint={moving ? null : onPrintSlips} />
      </div>
    </Window>
  )
}

function MovementList({ shift, movements, onPrint }: { shift: Shift; movements: CashMovement[]; onPrint: (() => void) | null }) {
  const started = new Date(shift.openedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })
  return (
    <div className="flex min-w-0 flex-1 flex-col border-l border-slate-200 bg-slate-50">
      <div className="px-6 pt-6 text-slate-600">
        <div className="font-semibold text-slate-900">{shift.staffName}'s shift</div>
        Since {started}, with ₹{formatRupees(shift.openingPaise)}
      </div>
      <ul className="min-h-0 flex-1 divide-y divide-slate-200 overflow-y-auto px-6 py-3">
        {movements.length === 0 && <li className="py-3 text-slate-500">No cash put in or taken out yet</li>}
        {movements.map((m) => (
          <li key={m.id} className="flex justify-between gap-3 py-2.5">
            <span>{m.reason}<span className="block text-sm text-slate-500">{new Date(m.createdAt).toLocaleTimeString("en-IN", { timeStyle: "short" })} · {m.staffName}{m.approvedBy && `, approved by ${m.approvedBy}`}</span></span>
            <span className="font-semibold tabular-nums">{m.kind === "in" ? "+" : "−"}₹{formatRupees(m.amountPaise)}</span>
          </li>
        ))}
      </ul>
      {onPrint && <button tabIndex={-1} onClick={onPrint} className="m-6 mt-3 rounded-xl border border-slate-300 bg-white px-5 py-3 hover:bg-slate-50">Print the cash slip again (F10)</button>}
    </div>
  )
}
