import { useEffect, useState, type KeyboardEvent } from "react"
import { mobileOf, type Customer } from "../../../shared/customers"
import { pos } from "../../lib/api"
import { plainButton, primaryButton, textInput, Window } from "../Window"

interface Props {
  current: Customer | null
  onDone: (customer: Customer | null) => void
  onCancel: () => void
}

/**
 * F3 in payment: the customer's mobile number, if they want to give it, and a name. The last 4 digits list the customers
 * billed here whose number ends in them (↑ ↓, Enter), for the cashier to confirm the name; a whole number billed before fills in the name.
 */
export function CustomerWindow({ current, onDone, onCancel }: Props) {
  const [phone, setPhone] = useState(current?.phone ?? "")
  const [error, setError] = useState<string | null>(null)
  const { name, setName, known } = useKnownName(phone, current)
  const ending = useEnding(phone)
  const save = () => {
    const chosen = ending.matches[ending.index] as Customer | undefined
    if (chosen) return onDone(chosen)
    if (/^\d{4}$/.test(phone.trim())) return setError(`No customer billed here has a number ending in ${phone.trim()}: type the whole number`)
    if (phone.trim() === "") return onDone(null)
    const mobile = mobileOf(phone)
    if (!mobile) return setError("A mobile number has 10 digits and starts with 6, 7, 8 or 9")
    onDone({ phone: mobile, name: name.trim() })
  }
  return (
    <Window title="Customer's phone" keys={{ Escape: onCancel }}>
      <form className="space-y-4 p-8" onKeyDown={ending.onKeyDown} onSubmit={(e) => { e.preventDefault(); save() }}>
        <label className="block">
          <span className="text-sm text-slate-500">Mobile number, or its last 4 digits (empty: no customer)</span>
          <input autoFocus inputMode="tel" value={phone} maxLength={16} onChange={(e) => { setPhone(e.target.value); setError(null) }} className={`${textInput} text-2xl font-bold tabular-nums`} />
        </label>
        {ending.matches.length > 0 ? <Matches matches={ending.matches} index={ending.index} /> : (
          <label className="block">
            <span className="text-sm text-slate-500">{known ? "Name (a manager changes it in Customers, F2)" : "Name (optional)"}</span>
            <input value={name} maxLength={60} disabled={known} onChange={(e) => setName(e.target.value)} className={`${textInput} disabled:bg-slate-50`} />
          </label>
        )}
        <p className="text-sm text-slate-500">Only the last 4 digits are printed on the bill.</p>
        {error && <p className="text-red-600">{error}</p>}
        <div className="flex gap-3">
          <button type="button" tabIndex={-1} onClick={onCancel} className={plainButton}>Cancel (Esc)</button>
          <button className={`${primaryButton} flex-1`}>{phone.trim() ? "Use it (Enter)" : "No customer (Enter)"}</button>
        </div>
      </form>
    </Window>
  )
}

function Matches({ matches, index }: { matches: Customer[]; index: number }) {
  return (
    <div>
      <div className="mb-1 text-sm text-slate-500">Ask the customer's name to be sure (↑ ↓, Enter)</div>
      <ul className="space-y-2">
        {matches.map((c, i) => (
          <li key={c.phone} className={`flex justify-between rounded-lg border px-3 py-2 ${i === index ? "border-brand bg-brand/5 font-semibold text-brand" : "border-slate-200"}`}>
            <span>{c.name || "No name"}</span><span className="tabular-nums">{c.phone}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** 4 digits typed: the customers billed here whose number ends in them, and the one highlighted */
function useEnding(phone: string) {
  const [matches, setMatches] = useState<Customer[]>([])
  const [index, setIndex] = useState(0)
  const digits = /^\d{4}$/.test(phone.trim()) ? phone.trim() : null
  useEffect(() => {
    setIndex(0)
    if (!digits) return setMatches([])
    let latest = true
    void pos.customersEnding(digits).then((found) => latest && setMatches(found))
    return () => void (latest = false)
  }, [digits])
  const onKeyDown = (e: KeyboardEvent) => {
    if (matches.length === 0 || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return
    e.preventDefault()
    setIndex((i) => (i + (e.key === "ArrowUp" ? -1 : 1) + matches.length) % matches.length)
  }
  return { matches: digits ? matches : [], index, onKeyDown }
}

/** A number billed before shows its name, which only a manager changes (Customers, F2); a new number takes a typed one */
function useKnownName(phone: string, current: Customer | null) {
  const [typed, setTyped] = useState(current?.name ?? "")
  const [found, setFound] = useState<Customer | null>(null)
  const mobile = mobileOf(phone)
  useEffect(() => {
    if (!mobile) return
    let latest = true
    void pos.findCustomer(mobile).then((customer) => latest && setFound({ phone: mobile, name: customer?.name ?? "" }))
    return () => void (latest = false)
  }, [mobile])
  const known = found !== null && found.phone === mobile && found.name !== "" ? found.name : null
  return { name: known ?? typed, setName: setTyped, known: known !== null }
}
