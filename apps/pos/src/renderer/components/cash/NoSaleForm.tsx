import { useState, type KeyboardEvent } from "react"
import { NO_SALE_REASONS, noSaleReason, OTHER_REASON } from "../../../shared/counterRecord"
import { useAttempt } from "../../hooks/useAttempt"
import { useScanGuard } from "../../hooks/useScanGuard"
import { PinBox } from "../PinBox"
import { plainButton, primaryButton, textInput } from "../Window"

interface Props {
  /** A cashier needs a manager's PIN; a manager doesn't */
  needsManager: boolean
  onOpen: (reason: string, pin: string) => Promise<void>
  onDone: () => void
  onBack: () => void
}

/** The drawer opened with no sale: why (↑ ↓), and for a cashier a manager's PIN. It goes in the counter's record. */
export function NoSaleForm({ needsManager, onOpen, onDone, onBack }: Props) {
  const { busy, error, setError, attempt } = useAttempt()
  const [chosen, setChosen] = useState<string>(NO_SALE_REASONS[0])
  const [typed, setTyped] = useState("")
  const [pin, setPin] = useState("")
  useScanGuard(true, () => { setPin(""); setError("That was a barcode scan") })
  const reason = noSaleReason(chosen, typed)
  const ready = reason !== null && (pin !== "" || !needsManager)
  const open = () => void attempt(async () => {
    if (!reason || !ready) return
    await onOpen(reason, pin)
    onDone()
  }).then((ok) => ok || setPin(""))
  const onKeyDown = (e: KeyboardEvent) => {
    const i = NO_SALE_REASONS.indexOf(chosen as (typeof NO_SALE_REASONS)[number])
    const step = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0
    if (step !== 0) setChosen(NO_SALE_REASONS[(i + step + NO_SALE_REASONS.length) % NO_SALE_REASONS.length])
    else if (e.key !== "Enter" || !e.repeat) return
    e.preventDefault()
  }
  return (
    <form className="w-[460px] shrink-0 space-y-5 overflow-y-auto p-8" onKeyDown={onKeyDown} onSubmit={(e) => { e.preventDefault(); open() }}>
      <h3 className="text-lg font-semibold">Open the drawer, no sale</h3>
      <div>
        <div className="mb-1 text-sm text-slate-500">Why (↑ ↓)</div>
        <div className="space-y-2">
          {NO_SALE_REASONS.map((r) => <button key={r} type="button" tabIndex={-1} onClick={() => setChosen(r)} className={`block w-full rounded-lg border px-3 py-2 text-left ${r === chosen ? "border-brand bg-brand/5 font-semibold text-brand" : "border-slate-200 text-slate-600"}`}>{r}</button>)}
        </div>
      </div>
      {chosen === OTHER_REASON && (
        <label className="block">
          <span className="text-sm text-slate-500">What for?</span>
          <input autoFocus value={typed} maxLength={60} onChange={(e) => setTyped(e.target.value)} className={textInput} />
        </label>
      )}
      {needsManager && <PinBox autoFocus={chosen !== OTHER_REASON} label="A manager's PIN" value={pin} onChange={setPin} />}
      <p className="text-sm text-slate-500">It goes in the counter's record and on the shift summary.</p>
      {error && <p className="text-red-600">{error}</p>}
      <div className="flex gap-3">
        <button type="button" tabIndex={-1} onClick={onBack} className={plainButton}>Back (Esc)</button>
        <button autoFocus={!needsManager && chosen !== OTHER_REASON} disabled={busy || !ready} className={`${primaryButton} flex-1`}>Open the drawer (Enter)</button>
      </div>
    </form>
  )
}
