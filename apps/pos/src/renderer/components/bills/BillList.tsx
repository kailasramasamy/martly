import { useEffect, useRef } from "react"
import { formatRupees } from "../../../shared/billing"
import { MAX_BILLS, parseBillQuery } from "../../../shared/billSearch"
import { METHOD_LABEL } from "../../../shared/payments"
import type { BillSummary } from "../../../shared/types"

interface Props {
  /** Null until the first search has come back */
  bills: BillSummary[] | null
  index: number
  search: string
  /** The up and down keys move in this list */
  active: boolean
  onChoose: (index: number) => void
}

const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })
const day = (iso: string) => {
  const date = new Date(iso)
  const label = date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
  return date.toDateString() === new Date().toDateString() ? `Today, ${label}` : label
}

export function BillList({ bills, index, search, active, onChoose }: Props) {
  if (!bills) return <div className="w-[440px] shrink-0 border-r border-slate-200" />
  if (bills.length === 0) {
    return <p className="w-[440px] shrink-0 border-r border-slate-200 p-8 text-center text-slate-400">{search.trim() ? "No bill matches" : "No bills yet"}</p>
  }
  return (
    <ul className="w-[440px] shrink-0 overflow-y-auto border-r border-slate-200">
      {bills.map((bill, i) => (
        <BillRow key={bill.id} bill={bill} heading={i === 0 || day(bills[i - 1].createdAt) !== day(bill.createdAt) ? day(bill.createdAt) : null}
          selected={i === index} active={active} onClick={() => onChoose(i)} />
      ))}
      {bills.length >= MAX_BILLS && parseBillQuery(search).kind !== "day" && (
        <li className="p-4 text-center text-sm text-slate-400">Showing the latest {MAX_BILLS}. Type a date to see all of a day's bills.</li>
      )}
    </ul>
  )
}

function BillRow({ bill, heading, selected, active, onClick }: { bill: BillSummary; heading: string | null; selected: boolean; active: boolean; onClick: () => void }) {
  const row = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (selected) row.current?.scrollIntoView({ block: "nearest" })
  }, [selected])
  return (
    <li ref={row}>
      {heading && <div className="bg-slate-50 px-4 py-1.5 text-sm font-medium text-slate-500">{heading}</div>}
      <div onClick={onClick} className={`cursor-pointer border-b border-slate-100 px-4 py-2.5 ${!selected ? "hover:bg-slate-50" : active ? "bg-amber-50 shadow-[inset_4px_0_0_#f59e0b]" : "bg-slate-100"}`}>
        <div className="flex justify-between font-medium">
          <span>{bill.invoiceNo}</span>
          <span className={`tabular-nums ${bill.cancelled ? "text-slate-400 line-through" : ""}`}>₹{formatRupees(bill.payablePaise)}</span>
        </div>
        <div className="flex justify-between text-sm text-slate-500">
          <span>{time(bill.createdAt)} · {bill.itemCount} {bill.itemCount === 1 ? "item" : "items"}</span>
          <span>
            {bill.cancelled && <b className="mr-2 text-red-600">Cancelled</b>}
            {bill.returnedPaise > 0 && <b className="mr-2 text-red-600">₹{formatRupees(bill.returnedPaise)} returned</b>}
            {!bill.printed && !bill.cancelled && <b className="mr-2 text-red-600">Not printed</b>}
            {bill.methods.map((m) => METHOD_LABEL[m]).join(" + ")}
          </span>
        </div>
      </div>
    </li>
  )
}
