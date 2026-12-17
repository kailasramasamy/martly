import { useState, type KeyboardEvent } from "react"
import { ROLE_LABEL, type Role, type Staff } from "../../../shared/staff"
import { useAttempt } from "../../hooks/useAttempt"
import { useScanGuard } from "../../hooks/useScanGuard"
import { pos } from "../../lib/api"
import { PinBox } from "../PinBox"
import { plainButton, primaryButton, textInput } from "../Window"

const ROLE_KEYS: Record<string, Role> = { F5: "cashier", F6: "manager" }

interface Props {
  /** Null adds someone */
  person: Staff | null
  onSaved: (message: string) => Promise<void>
  /** Back to the list of Settings tabs */
  onBack: () => void
}

export function StaffForm({ person, onSaved, onBack }: Props) {
  const [name, setName] = useState(person?.name ?? "")
  const [role, setRole] = useState<Role>(person?.role ?? "cashier")
  const [pin, setPin] = useState("")
  const [again, setAgain] = useState("")
  const [managerPin, setManagerPin] = useState("")
  const { busy, error, attempt } = useAttempt()
  const clearPins = () => { setPin(""); setAgain(""); setManagerPin("") }
  useScanGuard(true, clearPins)

  const run = async (request: () => Promise<unknown>, message: string) => {
    if (await attempt(async () => void (await request()))) {
      clearPins()
      await onSaved(message)
    } else setManagerPin("")
  }
  const ready = managerPin !== "" && pin === again && (person ? pin !== "" || role !== person.role : name.trim() !== "" && pin !== "")
  const save = () => {
    if (!ready) return
    if (!person) return void run(() => pos.addStaff({ name, role, pin }, managerPin), `${name.trim()} can log in now`)
    void run(() => pos.changeStaff(person.id, { role, active: person.active, pin: pin || null }, managerPin), `${person.name} is changed`)
  }
  const setActive = () => {
    if (person && managerPin) void run(() => pos.changeStaff(person.id, { role: person.role, active: !person.active, pin: pin && pin === again ? pin : null }, managerPin), person.active ? `${person.name} can't log in any more` : `${person.name} can log in again`)
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key in ROLE_KEYS) setRole(ROLE_KEYS[e.key])
    else if (e.key === "F8" && !e.repeat) setActive()
    else return
    e.preventDefault()
  }
  return (
    <form className="space-y-5" onKeyDown={onKeyDown} onSubmit={(e) => { e.preventDefault(); save() }}>
      {person ? <h3 className="text-lg font-semibold">{person.name}{!person.active && " (left)"}</h3> : (
        <label className="block">
          <span className="text-sm text-slate-500">Name</span>
          <input autoFocus value={name} maxLength={24} onChange={(e) => setName(e.target.value)} className={textInput} />
        </label>
      )}
      <RoleChoice role={role} onChoose={setRole} />
      <PinBox key={person?.id ?? "add"} autoFocus={person !== null} label={person ? "New PIN (empty keeps the old one)" : "PIN (4–8 digits)"} value={pin} onChange={setPin} />
      <PinBox label="Same PIN again" value={again} onChange={setAgain} />
      <PinBox label="Your manager PIN, to save this" value={managerPin} onChange={setManagerPin} />
      {again.length >= pin.length && again !== pin && <p className="text-red-600">The two PINs are different</p>}
      {error && <p className="text-red-600">{error}</p>}
      <div className="flex gap-3">
        <button type="button" tabIndex={-1} onClick={onBack} className={plainButton}>Back (Esc)</button>
        {person && <button type="button" tabIndex={-1} disabled={busy || !managerPin} onClick={setActive} className={plainButton}>{person.active ? "Has left" : "Is back"} (F8)</button>}
        <button tabIndex={-1} disabled={busy || !ready} className={`${primaryButton} flex-1`}>{person ? "Save" : "Add"} (Enter)</button>
      </div>
    </form>
  )
}

function RoleChoice({ role, onChoose }: { role: Role; onChoose: (role: Role) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
      {Object.entries(ROLE_KEYS).map(([key, r]) => (
        <button key={r} type="button" tabIndex={-1} onClick={() => onChoose(r)} className={`rounded-lg py-2 font-semibold ${r === role ? "bg-white text-brand shadow-sm" : "text-slate-500"}`}>{ROLE_LABEL[r]} <span className="text-xs font-normal">({key})</span></button>
      ))}
    </div>
  )
}
