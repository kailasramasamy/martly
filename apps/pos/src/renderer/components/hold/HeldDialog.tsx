import { useEffect, useRef, useState, type KeyboardEvent } from "react"
import { formatRupees } from "../../../shared/billing"
import type { BillTotals, HeldBill } from "../../../shared/types"
import { missedText, type MissedScan } from "../../../shared/unlisted"
import { usePanes } from "../../hooks/usePanes"
import { keepFocus } from "../../lib/focus"
import { HeldDetails } from "./HeldDetails"

interface Props {
  held: HeldBill[]
  /** The bill on screen: when it has items it goes on hold as the chosen one comes back, so two are never mixed */
  onScreen: BillTotals
  missedOnScreen: MissedScan[]
  onResume: (id: string) => Promise<void>
  onClose: () => void
}

/** Bills on hold (F4): the longest waiting first on the left, the chosen one's items on the right. */
export function HeldDialog({ held, onScreen, missedOnScreen, onResume, onClose }: Props) {
  const [index, setIndex] = useState(0)
  const panes = usePanes((by) => setIndex(Math.max(0, Math.min(held.length - 1, index + by))))
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => box.current?.focus(), [])
  const chosen: HeldBill | undefined = held[index]

  const resume = () => {
    if (chosen) void onResume(chosen.id).then(onClose)
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    if (e.key === "Enter" && e.target instanceof HTMLButtonElement) return // Enter presses a button that has focus
    if (e.key === "ArrowUp") panes.move(-1)
    else if (e.key === "ArrowDown") panes.move(1)
    else if (e.key === "Tab") panes.toggle()
    else if (e.key === "Enter") {
      if (!e.repeat) resume()
    } else if (e.key === "Escape" || (e.key === "F4" && !e.repeat)) onClose()
    else return
    e.preventDefault() // handled here; the cart must not act on it too
  }

  return (
    <div ref={box} tabIndex={-1} className="fixed inset-0 z-20 flex items-center justify-center bg-slate-900/50 outline-none" onMouseDown={keepFocus} onKeyDown={onKeyDown}>
      <div className={`flex max-w-[95vw] flex-col overflow-hidden rounded-2xl bg-white shadow-xl ${chosen ? "h-[70vh] w-[960px]" : "w-[460px]"}`}>
        <div className="flex items-center justify-between border-b border-slate-200 p-4">
          <h2 className="text-xl font-semibold">Bills on hold{held.length > 0 && ` (${held.length})`}</h2>
          <button onClick={onClose} className="rounded-xl border border-slate-200 px-4 py-2 hover:bg-slate-50">Close (Esc)</button>
        </div>
        {chosen ? (
          <div className="flex min-h-0 flex-1">
            <ul className="w-[360px] shrink-0 overflow-y-auto border-r border-slate-200">
              {held.map((bill, i) => <HeldRow key={bill.id} bill={bill} selected={i === index} active={!panes.itemsActive} onClick={() => { panes.toList(); setIndex(i) }} />)}
            </ul>
            <HeldDetails bill={chosen} onScreen={onScreen} missedOnScreen={missedOnScreen} panes={panes} onResume={resume} />
          </div>
        ) : (
          <p className="p-8 text-center text-slate-400">No bills on hold. F3 holds the bill on screen.</p>
        )}
      </div>
    </div>
  )
}

function HeldRow({ bill, selected, active, onClick }: { bill: HeldBill; selected: boolean; active: boolean; onClick: () => void }) {
  const row = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (selected) row.current?.scrollIntoView({ block: "nearest" })
  }, [selected])
  const since = new Date(bill.savedAt)
  const today = since.toDateString() === new Date().toDateString()
  const when = since.toLocaleString("en-IN", { ...(today ? {} : { day: "numeric", month: "short" }), hour: "numeric", minute: "2-digit" })
  return (
    <li ref={row} onClick={onClick} className={`cursor-pointer border-b border-slate-100 px-4 py-3 ${!selected ? "hover:bg-slate-50" : active ? "bg-amber-50 shadow-[inset_4px_0_0_#f59e0b]" : "bg-slate-100"}`}>
      <div className="flex justify-between gap-3 font-medium">
        {/* without a note, the first item is the best clue to whose bill it is */}
        <span className="truncate">{bill.note ?? bill.lines[0]?.name ?? bill.missed[0].barcode}</span>
        <span className="tabular-nums">₹{formatRupees(bill.payablePaise)}</span>
      </div>
      <div className="text-sm text-slate-500">{when} · {bill.itemCount} {bill.itemCount === 1 ? "item" : "items"}{bill.missed.length > 0 && <span className="text-red-600"> · {missedText(bill.missed)}</span>}</div>
    </li>
  )
}
