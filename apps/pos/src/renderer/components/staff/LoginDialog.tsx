import { useState } from "react"
import type { Session } from "../../../shared/cash"
import { ROLE_LABEL } from "../../../shared/staff"
import { useAttempt } from "../../hooks/useAttempt"
import { useScanGuard } from "../../hooks/useScanGuard"
import { pos } from "../../lib/api"
import { PinBox } from "../PinBox"
import { primaryButton, Window } from "../Window"

/** Who is at the counter: ↑ ↓ choose the name, then the PIN and Enter. Starts on whoever's shift is open. */
export function LoginDialog({ session, onDone }: { session: Session; onDone: () => Promise<void> }) {
  const { people, shift } = session
  const [index, setIndex] = useState(() => Math.max(0, people.findIndex((p) => p.id === shift?.staffId)))
  const [pin, setPin] = useState("")
  const { busy, error, setError, attempt } = useAttempt()
  useScanGuard(true, () => setPin(""))

  const choose = (next: number) => {
    if (busy) return
    setIndex((next + people.length) % people.length)
    setPin("")
    setError(null)
  }
  const submit = async () => {
    if (!pin) return
    if (await attempt(() => pos.logIn(people[index].id, pin))) await onDone()
    else setPin("")
  }
  return (
    <Window title="Who is at the counter?" solid keys={{ ArrowUp: () => choose(index - 1), ArrowDown: () => choose(index + 1) }}>
      <form className="flex min-h-0 flex-col gap-6 p-8" onSubmit={(e) => { e.preventDefault(); void submit() }}>
        <ul className="min-h-0 space-y-2 overflow-y-auto">
          {people.map((p, i) => (
            <li key={p.id} ref={(row) => { if (i === index) row?.scrollIntoView({ block: "nearest" }) }}>
              <button type="button" tabIndex={-1} onClick={() => choose(i)}
                className={`flex w-full items-center justify-between rounded-xl border-2 px-4 py-3 text-left text-lg ${i === index ? "border-brand bg-brand/5 font-semibold" : "border-slate-200 hover:bg-slate-50"}`}>
                <span>{p.name}</span>
                <span className="text-sm font-normal text-slate-500">{p.id === shift?.staffId ? "Shift open" : p.role === "manager" ? ROLE_LABEL.manager : ""}</span>
              </button>
            </li>
          ))}
        </ul>
        <PinBox key={index} autoFocus label={`${people[index].name}'s PIN`} value={pin} onChange={setPin} />
        {error && <p className="text-red-600">{error}</p>}
        <button tabIndex={-1} disabled={busy || !pin} className={primaryButton}>Log in (Enter)</button>
      </form>
    </Window>
  )
}
