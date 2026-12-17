import { useEffect, useRef, useState, type KeyboardEvent } from "react"
import { formatRupees } from "../../../shared/billing"
import { RECORD_LABEL, type CounterRecord, type RecordEntry, type RecordKind } from "../../../shared/counterRecord"
import { ipcErrorMessage } from "../../../shared/errors"
import { useLoneKeys } from "../../hooks/useLoneKeys"
import { pos } from "../../lib/api"
import { plainButton, Window } from "../Window"

const FILTERS: { label: string; kinds: RecordKind[] }[] = [
  { label: "Everything", kinds: ["removed", "lowered", "cleared", "no-sale"] },
  { label: "Items taken off", kinds: ["removed"] },
  { label: "Fewer of an item", kinds: ["lowered"] },
  { label: "Bills cleared", kinds: ["cleared"] },
  { label: "Drawer, no sale", kinds: ["no-sale"] },
]

/** "2026-12-17" in this computer's time; the counter's day starts at 5 a.m. */
export const dayOf = (at: Date) => {
  const d = new Date(at.getTime() - 5 * 3_600_000)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}
const shiftDay = (day: string, by: number) => {
  const [y, m, d] = day.split("-").map(Number)
  return dayOf(new Date(y, m - 1, d + by, 12))
}
const dayText = (day: string) => new Date(`${day}T12:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" })

/** For managers (F6): what came off bills before they were paid, and the drawer opened with no sale. ← → day, 1–5 what */
export function RecordDialog({ onBack }: { onBack: () => void }) {
  const today = dayOf(new Date())
  const [day, setDay] = useState(today)
  const [filter, setFilter] = useState(0)
  const [record, setRecord] = useState<CounterRecord | null>(null)
  const [error, setError] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => box.current?.focus(), [])
  useEffect(() => {
    let current = true
    pos.counterRecord(day).then((r) => current && (setRecord(r), setError(null)), (err: unknown) => current && setError(ipcErrorMessage(err)))
    return () => void (current = false)
  }, [day])
  const onNumber = useLoneKeys(Object.fromEntries(FILTERS.map((_, i) => [String(i + 1), () => setFilter(i)])))
  const onKeyDown = (e: KeyboardEvent) => {
    onNumber(e)
    if (e.key === "ArrowLeft") setDay(shiftDay(day, -1))
    else if (e.key === "ArrowRight" && day < today) setDay(shiftDay(day, 1))
  }
  const shown = record?.entries.filter((en) => FILTERS[filter].kinds.includes(en.kind)) ?? []
  return (
    <Window title="Counter record" width="w-[1000px]" keys={{ Escape: onBack }}>
      <div ref={box} tabIndex={-1} onKeyDown={onKeyDown} className="flex min-h-[520px] flex-col outline-none">
        <div className="flex items-center justify-between border-b border-slate-200 px-8 py-4">
          <span className="text-lg font-semibold">← {dayText(day)}{day === today && " (today)"} {day < today && "→"}</span>
          <div className="flex gap-2">
            {FILTERS.map((f, i) => <button key={f.label} tabIndex={-1} onClick={() => setFilter(i)} className={`rounded-lg border px-3 py-1.5 text-sm ${i === filter ? "border-brand bg-brand/5 font-semibold text-brand" : "border-slate-200 text-slate-600"}`}>{i + 1} {f.label}</button>)}
          </div>
        </div>
        {record && <Totals record={record} />}
        {error && <p className="px-8 py-3 text-red-600">{error}</p>}
        <ul className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto px-8">
          {record && shown.length === 0 && <li className="py-6 text-slate-500">Nothing on this day</li>}
          {shown.map((en, i) => <Entry key={i} entry={en} />)}
        </ul>
        <div className="flex items-center justify-between border-t border-slate-200 px-8 py-4 text-sm text-slate-500">
          ← → another day · 1–5 what to show · Esc back
          <button tabIndex={-1} onClick={onBack} className={plainButton}>Back (Esc)</button>
        </div>
      </div>
    </Window>
  )
}

function Totals({ record }: { record: CounterRecord }) {
  if (record.totals.length === 0) return null
  return (
    <div className="flex flex-wrap gap-3 border-b border-slate-200 bg-slate-50 px-8 py-3 text-sm">
      {record.totals.map((t) => (
        <span key={t.staffName} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5">
          <b>{t.staffName}</b>: {t.takenOff} taken off (₹{formatRupees(t.takenOffPaise)}) · {t.cleared} cleared (₹{formatRupees(t.clearedPaise)}) · {t.noSale} no sale
        </span>
      ))}
    </div>
  )
}

function Entry({ entry }: { entry: RecordEntry }) {
  const time = new Date(entry.at).toLocaleTimeString("en-IN", { timeStyle: "short" })
  return (
    <li className="flex items-center gap-4 py-2.5">
      <span className="w-20 shrink-0 tabular-nums text-slate-500">{time}</span>
      <span className="w-44 shrink-0 text-sm font-semibold text-slate-600">{RECORD_LABEL[entry.kind]}</span>
      <span className="min-w-0 flex-1 truncate">{entry.what}{entry.qtyText && <span className="text-slate-500"> × {entry.qtyText}</span>}</span>
      <span className="w-40 shrink-0 text-sm text-slate-500">{entry.staffName}{entry.approvedBy && `, PIN ${entry.approvedBy}`}</span>
      <span className="w-24 shrink-0 text-right font-semibold tabular-nums">{entry.kind === "no-sale" ? "" : `₹${formatRupees(entry.amountPaise)}`}</span>
    </li>
  )
}
