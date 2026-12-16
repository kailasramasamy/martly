import { useCallback, useEffect, useState } from "react"
import { ipcErrorMessage } from "../../../shared/errors"
import { ROLE_LABEL, type Staff } from "../../../shared/staff"
import { pos } from "../../lib/api"
import { Window } from "../Window"
import { StaffForm } from "./StaffForm"

/** Cashiers and managers (F2 in Settings): ↑ ↓ choose a person, the form on the right changes them. */
export function StaffDialog({ onClose }: { onClose: () => void }) {
  const [people, setPeople] = useState<Staff[]>([])
  const [index, setIndex] = useState(0)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const refresh = useCallback(
    () => pos.listStaff().then(setPeople, (err: unknown) => setMessage({ ok: false, text: ipcErrorMessage(err) })),
    [],
  )
  useEffect(() => void refresh(), [refresh])
  // the first row adds someone
  const rows: (Staff | null)[] = [null, ...people]
  const choose = (next: number) => {
    setIndex((next + rows.length) % rows.length)
    setMessage(null)
  }
  const person = rows[index]
  const saved = async (text: string) => {
    setMessage({ ok: true, text })
    await refresh()
  }
  return (
    <Window title="Cashiers and managers" width="w-[900px]" keys={{ Escape: onClose, ArrowUp: () => choose(index - 1), ArrowDown: () => choose(index + 1) }}>
      <div className="flex min-h-0">
        <ul className="w-[320px] shrink-0 space-y-1 overflow-y-auto border-r border-slate-200 bg-slate-50 p-4">
          {rows.map((p, i) => (
            <li key={p?.id ?? "add"} ref={(row) => { if (i === index) row?.scrollIntoView({ block: "nearest" }) }}>
              <button tabIndex={-1} onClick={() => choose(i)} className={`flex w-full justify-between rounded-lg px-4 py-3 text-left ${i === index ? "bg-brand text-white" : "hover:bg-slate-100"} ${p && !p.active ? "opacity-60" : ""}`}>
                <span className="font-medium">{p ? p.name : "+ Add a person"}</span>
                <span className="text-sm">{p && (p.active ? ROLE_LABEL[p.role] : "Left")}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="min-w-0 flex-1 overflow-y-auto p-8">
          <StaffForm key={person ? `${person.id}-${person.role}-${person.active}` : `add-${people.length}`} person={person} onSaved={saved} onClose={onClose} />
          {message && <p className={`mt-4 ${message.ok ? "text-emerald-700" : "text-red-600"}`}>{message.text}</p>}
        </div>
      </div>
    </Window>
  )
}
