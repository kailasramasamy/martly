import { useEffect, useRef, useState } from "react"
import { useAttempt } from "../../hooks/useAttempt"
import { useScanGuard } from "../../hooks/useScanGuard"
import { pos } from "../../lib/api"
import { printRecoveryCode } from "../../lib/recoveryCode"
import { PinBox } from "../PinBox"
import { plainButton, primaryButton, Window } from "../Window"
import { RecoveryCodeWindow } from "./RecoveryCodeWindow"

const day = (at: string) => new Date(at).toLocaleDateString("en-IN", { dateStyle: "medium" })

/** Under the list of people: whether the shop has a recovery code on paper, and a new one (F4, with a manager's PIN), which ends the old */
export function RecoveryCodeBox({ printRef }: { printRef: { current: (() => void) | null } }) {
  const [madeAt, setMadeAt] = useState<string | null | undefined>(undefined)
  const [asking, setAsking] = useState(false)
  const [code, setCode] = useState<string | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  // a window took the focus with it: Settings' keys need it back inside
  const refocus = () => requestAnimationFrame(() => button.current?.focus())
  useEffect(() => void pos.session().then((s) => setMadeAt(s.recoveryCodeAt)), [code])
  const made = (next: string) => {
    setAsking(false)
    setCode(next)
    void printRecoveryCode(next)
  }
  printRef.current = asking || code ? null : () => setAsking(true)
  return (
    <div className="space-y-2 border-t border-slate-200 p-4 text-sm">
      <p className={madeAt === null ? "font-semibold text-red-600" : "text-slate-500"}>
        {madeAt === null ? "No recovery code: a forgotten manager PIN has no way back" : madeAt && `Recovery code printed ${day(madeAt)}`}
      </p>
      <button ref={button} tabIndex={-1} onClick={() => setAsking(true)} className="w-full rounded-lg border border-slate-300 px-3 py-2 hover:bg-slate-50">Print a new recovery code (F4)</button>
      {asking && <AskPin onMade={made} onCancel={() => { setAsking(false); refocus() }} />}
      {code && <RecoveryCodeWindow code={code} onDone={() => { setCode(null); refocus() }} />}
    </div>
  )
}

/** A manager's PIN before a new code: the counter may have been left logged in */
function AskPin({ onMade, onCancel }: { onMade: (code: string) => void; onCancel: () => void }) {
  const [pin, setPin] = useState("")
  const { busy, error, attempt } = useAttempt()
  useScanGuard(true, () => setPin(""))
  const submit = () => {
    if (pin) void attempt(async () => onMade(await pos.newRecoveryCode(pin))).then((ok) => ok || setPin(""))
  }
  return (
    <Window title="New recovery code" keys={{ Escape: () => !busy && onCancel() }}>
      <form className="space-y-5 p-8" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <p className="text-slate-600">The code on paper now stops working. Keep the new one in its place.</p>
        <PinBox autoFocus label="A manager's PIN" value={pin} onChange={setPin} />
        {error && <p className="text-red-600">{error}</p>}
        <div className="flex gap-3">
          <button type="button" tabIndex={-1} disabled={busy} onClick={onCancel} className={plainButton}>Cancel (Esc)</button>
          <button disabled={busy || !pin} className={`${primaryButton} flex-1`}>Print the new code (Enter)</button>
        </div>
      </form>
    </Window>
  )
}
