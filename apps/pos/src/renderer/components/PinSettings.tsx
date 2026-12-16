import { useEffect, useState } from "react"
import { ipcErrorMessage } from "../../shared/errors"
import { pos } from "../lib/api"

const inputClass = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 outline-none focus:border-brand"

/** Setting or changing the manager PIN. Saved on its own, as it never travels with the other settings. */
export function PinSettings({ onUnsaved }: { onUnsaved: (unsaved: boolean) => void }) {
  const [isSet, setIsSet] = useState(false)
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [again, setAgain] = useState("")
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  useEffect(() => {
    void pos.hasPin().then(setIsSet, (err: unknown) => setResult({ ok: false, text: ipcErrorMessage(err) }))
  }, [])

  const unsaved = current !== "" || next !== "" || again !== ""
  useEffect(() => onUnsaved(unsaved), [unsaved, onUnsaved])

  const save = async () => {
    try {
      await pos.setPin(next, current)
      setIsSet(true)
      setResult({ ok: true, text: isSet ? "PIN changed" : "PIN set" })
      setNext("")
      setAgain("")
    } catch (err) {
      setResult({ ok: false, text: ipcErrorMessage(err) })
    }
    setCurrent("")
  }
  const box = (label: string, value: string, onChange: (v: string) => void) => (
    <label className="block flex-1 text-sm">
      <span className="text-slate-500">{label}</span>
      <input className={inputClass} type="password" inputMode="numeric" autoComplete="off" maxLength={8} value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))} />
    </label>
  )
  return (
    <div className="rounded-xl bg-slate-50 p-3">
      <div className="flex items-end gap-3">
        {isSet && box("Current PIN", current, setCurrent)}
        {box(isSet ? "New PIN (4–8 digits)" : "Manager PIN (4–8 digits)", next, setNext)}
        {box("Same PIN again", again, setAgain)}
        <button disabled={next.length < 4 || next !== again || (isSet && !current)} onClick={() => void save()} className="rounded-lg border border-slate-300 bg-white px-4 py-2 hover:bg-slate-100 disabled:text-slate-300">
          {isSet ? "Change PIN" : "Set PIN"}
        </button>
      </div>
      <p className="mt-2 text-sm text-slate-500">Needed for returns, undoing a return and cancelling bills.</p>
      {again.length >= next.length && again !== next && <p className="mt-2 text-sm text-red-600">The two PINs are different</p>}
      {result && <p className={`mt-2 text-sm ${result.ok ? "text-emerald-700" : "text-red-600"}`}>{result.text}</p>}
    </div>
  )
}
