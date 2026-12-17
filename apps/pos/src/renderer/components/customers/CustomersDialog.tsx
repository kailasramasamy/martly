import { useEffect, useState, type KeyboardEvent } from "react"
import { formatRupees } from "../../../shared/billing"
import type { CustomerSummary } from "../../../shared/customers"
import { useAttempt } from "../../hooks/useAttempt"
import { pos } from "../../lib/api"
import { plainButton, primaryButton, textInput, Window } from "../Window"

interface Props {
  isManager: boolean
  /** Enter: the customer's bills in Past bills */
  onBills: (phone: string) => void
  onClose: () => void
}

/** F2: customers billed on this counter, by number, its last digits or name; their points, bills and last visit */
export function CustomersDialog({ isManager, onBills, onClose }: Props) {
  const [search, setSearch] = useState("")
  const [index, setIndex] = useState(0)
  const [renaming, setRenaming] = useState<CustomerSummary | null>(null)
  const [version, setVersion] = useState(0)
  const customers = useCustomers(search, version)
  const chosen = customers[Math.min(index, customers.length - 1)] as CustomerSummary | undefined
  const onKeyDown = (e: KeyboardEvent) => {
    const move = { ArrowUp: -1, ArrowDown: 1 }[e.key]
    if (!move || customers.length === 0) return
    e.preventDefault()
    setIndex((i) => Math.max(0, Math.min(customers.length - 1, i + move)))
  }
  const keys = { Escape: onClose, ...(isManager && chosen ? { F3: () => setRenaming(chosen) } : {}) }
  if (renaming) return <RenameWindow customer={renaming} onDone={() => { setRenaming(null); setVersion((v) => v + 1) }} />
  return (
    <Window title="Customers" width="w-[760px]" keys={keys}>
      <form className="flex min-h-0 flex-col gap-3 p-6" onKeyDown={onKeyDown} onSubmit={(e) => { e.preventDefault(); if (chosen) onBills(chosen.phone) }}>
        <input autoFocus value={search} maxLength={40} placeholder="Mobile number, its last digits, or a name" onChange={(e) => { setSearch(e.target.value); setIndex(0) }} className={`${textInput} text-xl`} />
        <CustomerList customers={customers} chosen={chosen} searching={search.trim() !== ""} />
        <p className="text-sm text-slate-500">↑ ↓ choose · Enter their bills{isManager ? " · F3 change the name" : ""} · Esc close. Points are this counter's until Martly sync.</p>
      </form>
    </Window>
  )
}

function CustomerList({ customers, chosen, searching }: { customers: CustomerSummary[]; chosen: CustomerSummary | undefined; searching: boolean }) {
  if (customers.length === 0) return <p className="py-8 text-center text-slate-500">{searching ? "No customer found" : "No customers yet: they come from bills with a phone number"}</p>
  return (
    <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto" style={{ maxHeight: "55vh" }}>
      {customers.map((c) => (
        <li key={c.phone} ref={(el) => { if (c === chosen) el?.scrollIntoView({ block: "nearest" }) }}
          className={`grid grid-cols-[1fr_8rem_6rem_7rem_8rem] items-baseline gap-3 rounded-lg border px-3 py-2 ${c === chosen ? "border-brand bg-brand/5" : "border-transparent"}`}>
          <span className="truncate font-semibold">{c.name || "No name"}</span>
          <span className="tabular-nums">{c.phone}</span>
          <span className="text-right font-semibold tabular-nums text-emerald-700">{c.points} pts</span>
          <span className="text-right tabular-nums text-slate-600">{c.bills} {c.bills === 1 ? "bill" : "bills"}, ₹{formatRupees(c.spentPaise).replace(/\.00$/, "")}</span>
          <span className="text-right text-sm text-slate-500">{new Date(c.lastAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>
        </li>
      ))}
    </ul>
  )
}

function useCustomers(search: string, version: number): CustomerSummary[] {
  const [found, setFound] = useState<CustomerSummary[]>([])
  useEffect(() => {
    let latest = true
    void pos.listCustomers(search).then((list) => latest && setFound(list))
    return () => void (latest = false)
  }, [search, version])
  return found
}

/** A manager fixes a misspelt name; bills already made keep theirs */
function RenameWindow({ customer, onDone }: { customer: CustomerSummary; onDone: () => void }) {
  const [name, setName] = useState(customer.name)
  const { busy, error, attempt } = useAttempt()
  const save = () => void attempt(() => pos.renameCustomer(customer.phone, name)).then((ok) => ok && onDone())
  return (
    <Window title={`Name for ${customer.phone}`} keys={{ Escape: onDone }}>
      <form className="space-y-4 p-8" onSubmit={(e) => { e.preventDefault(); save() }}>
        <input autoFocus value={name} maxLength={60} onFocus={(e) => e.target.select()} onChange={(e) => setName(e.target.value)} className={textInput} />
        {error && <p className="text-red-600">{error}</p>}
        <div className="flex gap-3">
          <button type="button" tabIndex={-1} onClick={onDone} className={plainButton}>Cancel (Esc)</button>
          <button disabled={busy} className={`${primaryButton} flex-1`}>Save (Enter)</button>
        </div>
      </form>
    </Window>
  )
}
