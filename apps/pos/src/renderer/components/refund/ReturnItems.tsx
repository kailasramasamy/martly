import { useEffect, useRef, useState, type KeyboardEvent } from "react"
import { formatRupees } from "../../../shared/billing"
import { itemId } from "../../../shared/mrp"
import { daysSince } from "../../../shared/refunds"
import { DEFAULT_SCAN_OPTIONS } from "../../../shared/scanner"
import type { CartLine, SavedBill } from "../../../shared/types"
import { kilosText, qtyText, rateText } from "../../../shared/weight"
import type { RefundDraft } from "../../hooks/useRefund"
import { useScanGuard } from "../../hooks/useScanGuard"
import { pos } from "../../lib/api"
import { WeightDialog } from "../weight/WeightDialog"

interface Props {
  bill: SavedBill
  draft: RefundDraft
  returnDays: number
  onClose: () => void
}

/** First step of a return: how many of each item came back. ↑ ↓ choose, + − change, A takes everything; scanning a pack adds one of it. */
export function ReturnItems({ bill, draft, returnDays, onClose }: Props) {
  const { before, left, qty, setQty, totals } = draft
  const [index, setIndex] = useState(() => Math.max(0, left.findIndex((n) => n > 0)))
  const box = useRef<HTMLDivElement>(null)
  /** The line whose weight is being typed */
  const [weighing, setWeighing] = useState<number | null>(null)
  useEffect(() => {
    if (weighing === null) box.current?.focus()
  }, [weighing])
  /** One more or less of a line; of a weighed one, the weight that came back, or none of it */
  const step = (line: number, by: 1 | -1, now = qty) => {
    if (!bill.lines[line].product.byWeight) draft.change(line, now[line] + by)
    else if (by < 0) draft.change(line, 0)
    else if (left[line] > 0) setWeighing(line)
  }
  const days = daysSince(bill.createdAt)

  const [notOnBill, setNotOnBill] = useState<string | null>(null)
  // a scan arrives as keys, and letters or a dash in the barcode would change quantities: those from before it are put back
  const burst = useRef({ lastKey: -Infinity, qty })
  const returnScanned = (code: string, matches: number[]) => {
    // the same barcode is on two rows when it was sold with two MRPs: the next one once the first is full
    const line = matches.find((i) => left[i] > burst.current.qty[i]) ?? matches[0] ?? -1
    setNotOnBill(line < 0 || left[line] === 0 ? code : null)
    if (line < 0) return
    setIndex(line)
    step(line, 1, burst.current.qty)
  }
  useScanGuard(weighing === null, (code) => {
    setQty(burst.current.qty)
    const matches = bill.lines.flatMap((l, i) => (l.product.barcode === code ? [i] : []))
    if (matches.length > 0) return returnScanned(code, matches)
    // another barcode of the item, such as the old pack's, added on the counter
    void pos.findByBarcode(code).then((found) => returnScanned(code, bill.lines.flatMap((l, i) => (found && itemId(l.product.id) === found.id ? [i] : []))))
  })

  const next = () => {
    if (totals.itemCount > 0) draft.goTo("refund")
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.timeStamp - burst.current.lastKey > DEFAULT_SCAN_OPTIONS.maxGapMs) burst.current.qty = qty
    burst.current.lastKey = e.timeStamp
    if (e.key === "ArrowUp") setIndex(Math.max(0, index - 1))
    else if (e.key === "ArrowDown") setIndex(Math.min(bill.lines.length - 1, index + 1))
    else if (e.key === "+" || e.key === "=" || e.key === "ArrowRight") step(index, 1)
    else if (e.key === "-" || e.key === "ArrowLeft") step(index, -1)
    else if (e.key.toLowerCase() === "a") draft.all()
    else if (e.key === "Enter") {
      if (!e.repeat) next()
    } else if (e.key === "Escape") onClose()
    else return
    e.preventDefault()
  }

  return (
    <>
    <div ref={box} tabIndex={-1} onKeyDown={onKeyDown} className="flex min-h-0 flex-1 flex-col outline-none">
      {days > returnDays && <p className="bg-amber-100 px-8 py-3 text-amber-900">Sold {days} days ago, after the {returnDays}-day limit. The manager decides.</p>}
      <Hint notOnBill={notOnBill} />
      <ul className="min-h-0 flex-1 overflow-y-auto">
        {bill.lines.map((line, i) => (
          <ReturnRow key={i} line={line} returned={before[i]} qty={qty[i]} selected={i === index} onSelect={() => setIndex(i)} onStep={(by) => step(i, by)} />
        ))}
      </ul>
      <Footer draft={draft} onNext={next} onClose={onClose} />
    </div>
    {weighing !== null && (
      <WeightDialog product={bill.lines[weighing].product} title="How much came back?" note={`${kilosText(left[weighing])} can come back`} grams={qty[weighing] || left[weighing]} submitLabel="Return this much"
        onWeight={(grams) => {
          if (grams > left[weighing]) return `Only ${kilosText(left[weighing])} can come back`
          draft.change(weighing, grams)
          setWeighing(null)
          return null
        }} onClose={() => setWeighing(null)} />
    )}
    </>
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
  onStep: (by: 1 | -1) => void
}

function ReturnRow({ line, returned, qty, selected, onSelect, onStep }: RowProps) {
  const row = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (selected) row.current?.scrollIntoView({ block: "nearest" })
  }, [selected])
  const left = line.qty - returned
  return (
    <li ref={row} onClick={onSelect} className={`flex items-center gap-4 border-b border-slate-100 px-8 py-4 ${selected ? "bg-amber-50 shadow-[inset_4px_0_0_#f59e0b]" : ""} ${left === 0 ? "text-slate-400" : ""}`}>
      <div className="min-w-0 flex-1">
        <div className="font-medium">{line.product.name}</div>
        <div className="text-sm text-slate-500">{qtyText(line.product, line.qty)} sold at ₹{rateText(line.product)}{line.product.mrpPaise !== null && `, MRP ${formatRupees(line.product.mrpPaise)}`}{returned > 0 && `, ${qtyText(line.product, returned)} returned already`}</div>
      </div>
      <Step label="−" disabled={qty === 0} onClick={() => onStep(-1)} />
      <span className={`${line.product.byWeight ? "w-28" : "w-8"} text-center text-xl font-bold tabular-nums`}>{qtyText(line.product, qty)}</span>
      <Step label="+" disabled={line.product.byWeight ? left === 0 : qty === left} onClick={() => onStep(1)} />
    </li>
  )
}

function Footer({ draft, onNext, onClose }: { draft: RefundDraft; onNext: () => void; onClose: () => void }) {
  const { totals, points } = draft
  return (
    <div className="space-y-5 border-t border-slate-200 px-8 py-6">
      <div className="flex justify-between text-xl font-bold"><span>Refund</span><span className="tabular-nums">₹{formatRupees(totals.payablePaise)}</span></div>
      {points > 0 && <p className="text-slate-600">Of it, {points} points go back to the customer: they paid that much in points</p>}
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
