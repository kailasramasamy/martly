import { useState, type KeyboardEvent } from "react"
import { formatRupees } from "../../../shared/billing"
import { MOVEMENT_LABEL, MOVEMENT_REASONS, parseCash, type CashMovement, type MovementKind } from "../../../shared/cash"
import { useAttempt } from "../../hooks/useAttempt"
import { useScanGuard } from "../../hooks/useScanGuard"
import { pos } from "../../lib/api"
import { PinBox } from "../PinBox"
import { plainButton, primaryButton, textInput } from "../Window"

interface Props {
  kind: MovementKind
  needsManager: boolean
  onMoved: (movement: CashMovement) => void
  onBack: () => void
}

/** Cash put in or taken out: the amount, the reason (↑ ↓), Enter. */
export function MovementForm({ kind, needsManager, onMoved, onBack }: Props) {
  const { busy, error, setError, attempt } = useAttempt()
  const [reason, setReason] = useState(MOVEMENT_REASONS[kind][0])
  const [text, setText] = useState("")
  const [pin, setPin] = useState("")
  useScanGuard(true, () => { setText(""); setPin(""); setError("That was a barcode scan, not an amount") })
  const paise = parseCash(text)
  const ready = paise !== null && paise > 0 && (pin !== "" || !needsManager)
  const reasons = MOVEMENT_REASONS[kind]
  const save = () => void attempt(async () => {
    if (!ready) return
    onMoved(await pos.moveCash({ kind, amountPaise: paise, reason }, pin))
  }).then((ok) => ok || setPin(""))
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") setReason(reasons[(reasons.indexOf(reason) + (e.key === "ArrowUp" ? -1 : 1) + reasons.length) % reasons.length])
    else if (e.key !== "Enter" || !e.repeat) return
    e.preventDefault()
  }
  return (
    <form className="w-[460px] shrink-0 space-y-5 overflow-y-auto p-8" onKeyDown={onKeyDown} onSubmit={(e) => { e.preventDefault(); save() }}>
      <h3 className="text-lg font-semibold">{MOVEMENT_LABEL[kind]}</h3>
      <label className="block">
        <span className="text-sm text-slate-500">Amount (₹)</span>
        <input autoFocus inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} className={`${textInput} text-2xl font-bold tabular-nums`} />
      </label>
      <div>
        <div className="mb-1 text-sm text-slate-500">Reason (↑ ↓)</div>
        <div className="space-y-2">
          {reasons.map((r) => <button key={r} type="button" tabIndex={-1} onClick={() => setReason(r)} className={`block w-full rounded-lg border px-3 py-2 text-left ${r === reason ? "border-brand bg-brand/5 font-semibold text-brand" : "border-slate-200 text-slate-600"}`}>{r}</button>)}
        </div>
      </div>
      {needsManager && <PinBox label="The cash was counted already: manager's PIN" value={pin} onChange={setPin} />}
      {error && <p className="text-red-600">{error}</p>}
      <div className="flex gap-3">
        <button type="button" tabIndex={-1} onClick={onBack} className={plainButton}>Back (Esc)</button>
        <button tabIndex={-1} disabled={busy || !ready} className={`${primaryButton} flex-1`}>{kind === "in" ? "Put in" : "Take out"}{paise ? ` ₹${formatRupees(paise)}` : ""} (Enter)</button>
      </div>
    </form>
  )
}
