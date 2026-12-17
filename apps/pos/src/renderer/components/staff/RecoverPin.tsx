import { useState } from "react"
import type { Staff } from "../../../shared/staff"
import { useAttempt } from "../../hooks/useAttempt"
import { useScanGuard } from "../../hooks/useScanGuard"
import { pos } from "../../lib/api"
import { printRecoveryCode } from "../../lib/recoveryCode"
import { PinBox } from "../PinBox"
import { plainButton, primaryButton, textInput, Window } from "../Window"
import { RecoveryCodeWindow } from "./RecoveryCodeWindow"

interface Props {
  managers: Staff[]
  /** Who was chosen on the login screen, if a manager */
  chosenId: string | null
  onDone: () => void
}

/** A manager who forgot their PIN: the recovery code from the safe and a new PIN; the next code prints at once */
export function RecoverPin({ managers, chosenId, onDone }: Props) {
  const [index, setIndex] = useState(() => Math.max(0, managers.findIndex((m) => m.id === chosenId)))
  const [code, setCode] = useState("")
  const [pin, setPin] = useState("")
  const [again, setAgain] = useState("")
  const [next, setNext] = useState<string | null>(null)
  const { busy, error, attempt } = useAttempt()
  useScanGuard(true, () => setCode(""))
  const ready = code.replace(/\D/g, "").length === 12 && pin.length >= 4 && pin === again
  const submit = () => {
    if (ready) void attempt(async () => {
      const made = await pos.recoverPin(code, managers[index].id, pin)
      setNext(made)
      void printRecoveryCode(made)
    })
  }
  const cancel = () => {
    if (!busy) onDone()
  }
  const move = (by: number) => setIndex((index + by + managers.length) % managers.length)
  if (next) return <RecoveryCodeWindow code={next} onDone={onDone} />
  return (
    <Window title="Forgot a manager PIN" solid keys={{ Escape: cancel, ArrowUp: () => move(-1), ArrowDown: () => move(1) }}>
      <form className="space-y-5 p-8" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <p className="text-lg">Manager: <span className="font-semibold">{managers[index].name}</span>{managers.length > 1 && <span className="text-sm text-slate-500"> (↑ ↓ another)</span>}</p>
        <label className="block">
          <span className="text-sm text-slate-500">Recovery code, from the paper kept in the safe</span>
          <input autoFocus inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} className={`${textInput} font-mono tracking-wider`} />
        </label>
        <PinBox label="New PIN (4–8 digits)" value={pin} onChange={setPin} />
        <PinBox label="Same PIN again" value={again} onChange={setAgain} />
        {again.length >= pin.length && again !== pin && <p className="text-red-600">The two PINs are different</p>}
        {error && <p className="text-red-600">{error}</p>}
        <div className="flex gap-3">
          <button type="button" tabIndex={-1} disabled={busy} onClick={cancel} className={plainButton}>Cancel (Esc)</button>
          <button disabled={busy || !ready} className={`${primaryButton} flex-1`}>Change the PIN (Enter)</button>
        </div>
      </form>
    </Window>
  )
}
