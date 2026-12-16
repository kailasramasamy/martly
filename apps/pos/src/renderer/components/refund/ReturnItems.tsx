import { useEffect, useRef, useState, type KeyboardEvent } from "react"
import { formatRupees } from "../../../shared/billing"
import { daysSince } from "../../../shared/refunds"
import { DEFAULT_SCAN_OPTIONS } from "../../../shared/scanner"
import type { CartLine, SavedBill } from "../../../shared/types"
import type { RefundDraft } from "../../hooks/useRefund"
import { useScanGuard } from "../../hooks/useScanGuard"

interface Props {
  bill: SavedBill
  draft: RefundDraft
  returnDays: number
  onClose: () => void
}

/** First step of a return: how many of each item came back. ↑ ↓ choose, + − change, A takes everything; scanning a pack adds one of it. */
export function ReturnItems({ bill, draft, returnDays, onClose }: Props) {
  const { before, left, qty, setQty, change, totals } = draft
  const [index, setIndex] = useState(() => Math.max(0, left.findIndex((n) => n > 0)))
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => box.current?.focus(), [])
  const days = daysSince(bill.createdAt)

  const [notOnBill, setNotOnBill] = useState<string | null>(null)
  // a scan arrives as keys, and letters or a dash in the barcode would change quantities: those from before it are put back
  const burst = useRef({ lastKey: -Infinity, qty })
  useScanGuard(true, (code) => {
    const line = bill.lines.findIndex((l) => l.product.barcode === code)
    setQty(burst.current.qty)
    setNotOnBill(line < 0 || left[line] === 0 ? code : null)
    if (line < 0) return
    setIndex(line)
    change(line, burst.current.qty[line] + 1)
  })

  const next = () => {
    if (totals.itemCount > 0) draft.goTo("refund")
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.timeStamp - burst.current.lastKey > DEFAULT_SCAN_OPTIONS.maxGapMs) burst.current.qty = qty
    burst.current.lastKey = e.timeStamp
    if (e.key === "ArrowUp") setIndex(Math.max(0, index - 1))
    else if (e.key === "ArrowDown") setIndex(Math.min(bill.lines.length - 1, index + 1))
    else if (e.key === "+" || e.key === "=" || e.key === "ArrowRight") change(index, qty[index] + 1)
    else if (e.key === "-" || e.key === "ArrowLeft") change(index, qty[index] - 1)
    else if (e.key.toLowerCase() === "a") draft.all()
    else if (e.key === "Enter") {
      if (!e.repeat) next()
    } else if (e.key === "Escape") onClose()
    else return
    e.preventDefault()
  }

  return (
    <div ref={box} tabIndex={-1} onKeyDown={onKeyDown} className="flex min-h-0 flex-1 flex-col outline-none">
      {days > returnDays && <p className="bg-amber-100 px-8 py-3 text-amber-900">Sold {days} days ago, after the {returnDays}-day limit. The manager decides.</p>}
      <Hint notOnBill={notOnBill} />
      <ul className="min-h-0 flex-1 overflow-y-auto">
        {bill.lines.map((line, i) => (
          <ReturnRow key={i} line={line} returned={before[i]} qty={qty[i]} selected={i === index} onSelect={() => setIndex(i)} onChange={(to) => change(i, to)} />
        ))}
      </ul>
      <Footer draft={draft} onNext={next} onClose={onClose} />
    </div>
  )
}

function Hint({ notOnBill }: { notOnBill: string | null }) {
  return (
    <p className={`border-b border-slate-100 px-8 py-3 ${notOnBill ? "bg-red-50 font-medium text-red-700" : "text-slate-500"}`}>
      {notOnBill ? `${notOnBill} isn't on this bill, or was returned already` : "Scan the returned items, or choose with ↑ ↓ and change with + −"}
    </p>
  )
}

interface RowProps {
  line: CartLine
  returned: number
  qty: number
  selected: boolean
  onSelect: () => void
  onChange: (qty: number) => void
}

function ReturnRow({ line, returned, qty, selected, onSelect, onChange }: RowProps) {
  const row = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (selected) row.current?.scrollIntoView({ block: "nearest" })
  }, [selected])
  const left = line.qty - returned
  return (
    <li ref={row} onClick={onSelect} className={`flex items-center gap-4 border-b border-slate-100 px-8 py-4 ${selected ? "bg-amber-50 shadow-[inset_4px_0_0_#f59e0b]" : ""} ${left === 0 ? "text-slate-400" : ""}`}>
      <div className="min-w-0 flex-1">
        <div className="font-medium">{line.product.name}</div>
        <div className="text-sm text-slate-500">{line.qty} sold at ₹{formatRupees(line.product.pricePaise)}{returned > 0 && `, ${returned} returned already`}</div>
      </div>
      <Step label="−" disabled={qty === 0} onClick={() => onChange(qty - 1)} />
      <span className="w-8 text-center text-xl font-bold tabular-nums">{qty}</span>
      <Step label="+" disabled={qty === left} onClick={() => onChange(qty + 1)} />
    </li>
  )
}

function Footer({ draft, onNext, onClose }: { draft: RefundDraft; onNext: () => void; onClose: () => void }) {
  const { totals } = draft
  return (
    <div className="space-y-5 border-t border-slate-200 px-8 py-6">
      <div className="flex justify-between text-xl font-bold"><span>Refund</span><span className="tabular-nums">₹{formatRupees(totals.payablePaise)}</span></div>
      <div className="flex gap-3">
        <button tabIndex={-1} onClick={onClose} className="flex-1 rounded-xl border border-slate-300 px-4 py-3.5 hover:bg-slate-50">Close (Esc)</button>
        <button tabIndex={-1} onClick={draft.all} className="flex-1 rounded-xl border border-slate-300 px-4 py-3.5 hover:bg-slate-50">Everything (A)</button>
        <button tabIndex={-1} disabled={totals.itemCount === 0} onClick={onNext} className="flex-[1.5] rounded-xl bg-brand px-4 py-3.5 font-bold text-white hover:bg-brand-dark disabled:bg-slate-300">
          Next (Enter)
        </button>
      </div>
    </div>
  )
}

function Step({ label, disabled, onClick }: { label: string; disabled: boolean; onClick: () => void }) {
  return <button tabIndex={-1} disabled={disabled} onClick={onClick} className="h-10 w-10 rounded-lg bg-slate-100 text-xl font-semibold hover:bg-slate-200 disabled:opacity-30">{label}</button>
}
