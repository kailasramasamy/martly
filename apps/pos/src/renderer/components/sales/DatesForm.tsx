import { useState } from "react"
import { parseDays, type Days } from "../../../shared/salesReport"
import { textInput } from "../Window"

/** The first and last day, typed; Enter shows them. */
export function DatesForm({ onChoose }: { onChoose: (days: Days) => void }) {
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")
  const [error, setError] = useState<string | null>(null)
  const change = (set: (text: string) => void, text: string) => {
    set(text)
    setError(null)
  }
  const submit = () => {
    const days = parseDays(from, to)
    if (typeof days === "string") setError(days)
    else onChoose(days)
  }
  return (
    <form className="space-y-3 pt-2 text-sm text-slate-600" onSubmit={(e) => { e.preventDefault(); submit() }}>
      <label className="block">
        From, e.g. 1/12
        <input autoFocus value={from} onChange={(e) => change(setFrom, e.target.value)} className={textInput} />
      </label>
      <label className="block">
        To (Tab). Empty: one day
        <input value={to} onChange={(e) => change(setTo, e.target.value)} className={textInput} />
      </label>
      {error && <p className="text-red-600">{error}</p>}
      <button tabIndex={-1} className="w-full rounded-xl border border-brand px-4 py-2 font-semibold text-brand hover:bg-brand/5">Show (Enter)</button>
    </form>
  )
}
