import { useState } from "react"
import { useAttempt } from "../../hooks/useAttempt"
import { useScanGuard } from "../../hooks/useScanGuard"
import { pos } from "../../lib/api"
import { PinBox } from "../PinBox"
import { printRecoveryCode } from "../../lib/recoveryCode"
import { primaryButton, textInput, Window } from "../Window"
import { RecoveryCodeWindow } from "./RecoveryCodeWindow"

/** A counter where nobody has been added yet: the first person is a manager, who adds the others. */
export function FirstManager({ hadPin, onDone }: { hadPin: boolean; onDone: () => Promise<void> }) {
  const [name, setName] = useState("")
  const [pin, setPin] = useState("")
  const [again, setAgain] = useState("")
  const [oldPin, setOldPin] = useState("")
  const [code, setCode] = useState<string | null>(null)
  const { busy, error, attempt } = useAttempt()
  useScanGuard(true, () => { setPin(""); setAgain(""); setOldPin("") })
  const different = again.length >= pin.length && again !== pin
  const ready = name.trim() !== "" && pin.length >= 4 && pin === again && (oldPin !== "" || !hadPin)
  const submit = async () => {
    let made = ""
    if (!ready || !(await attempt(async () => void (made = await pos.addFirstManager(name, pin, oldPin))))) return
    setCode(made)
    void printRecoveryCode(made)
  }
  if (code) return <RecoveryCodeWindow code={code} onDone={() => void onDone()} />
  return (
    <Window title="Set up the first manager" solid>
      <form className="space-y-5 p-8" onSubmit={(e) => { e.preventDefault(); void submit() }}>
        <p className="text-slate-600">A manager approves returns, changes settings and adds the cashiers. Everyone gets their own PIN.</p>
        <label className="block">
          <span className="text-sm text-slate-500">Manager's name</span>
          <input autoFocus value={name} maxLength={24} onChange={(e) => setName(e.target.value)} className={textInput} />
        </label>
        {hadPin && <PinBox label="The manager PIN used until now" value={oldPin} onChange={setOldPin} />}
        <PinBox label="New PIN (4–8 digits)" value={pin} onChange={setPin} />
        <PinBox label="Same PIN again" value={again} onChange={setAgain} />
        {different && <p className="text-red-600">The two PINs are different</p>}
        {error && <p className="text-red-600">{error}</p>}
        <button disabled={busy || !ready} className={`${primaryButton} w-full`}>Save and log in (Enter)</button>
      </form>
    </Window>
  )
}
