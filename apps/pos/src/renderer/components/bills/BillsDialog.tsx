import { useRef, useState, type KeyboardEvent } from "react"
import { PAGE_ROWS } from "../../../shared/cartKeys"
import { refundProblem, undoableReturn, type ApprovalKind, type Refund } from "../../../shared/refunds"
import type { BillSummary, SavedBill } from "../../../shared/types"
import type { Notice } from "../../hooks/useBilling"
import { useBills } from "../../hooks/useBills"
import { usePanes } from "../../hooks/usePanes"
import { useScanGuard } from "../../hooks/useScanGuard"
import { keepFocus } from "../../lib/focus"
import { RefundDialog } from "../refund/RefundDialog"
import { UndoDialog } from "../refund/UndoDialog"
import { BillDetails } from "./BillDetails"
import { BillList } from "./BillList"

interface Props {
  notice: Notice | null
  returnDays: number
  onPrint: (bill: BillSummary) => Promise<void>
  onPrintRefund: (bill: SavedBill, refund: Refund, opensDrawer: boolean) => Promise<void>
  /** A scan while the list is open: there is nothing to add it to */
  onScan: () => void
  onClose: () => void
}

const MOVES: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, PageUp: -PAGE_ROWS, PageDown: PAGE_ROWS }

function handleKey(e: KeyboardEvent, actions: Record<string, () => void>, panes: ReturnType<typeof usePanes>, escape: () => void): void {
  if (e.key in MOVES) panes.move(MOVES[e.key])
  else if (e.key === "Tab") panes.toggle()
  else if (e.key in actions) {
    if (!e.repeat) actions[e.key]()
  } else if (e.key === "Escape") escape()
  else return
  e.preventDefault() // handled here; the cart must not act on it too
}

/** Past bills (F8): search on the left, the chosen bill on the right (Tab browses its items), F10 to print it again. */
export function BillsDialog({ notice, returnDays, onPrint, onPrintRefund, onScan, onClose }: Props) {
  const [search, setSearch] = useState("")
  const { bills, index, fresh, error, detail, choose, refresh } = useBills(search)
  const panes = usePanes((by) => choose(index + by))
  const openedWith = useRef(notice) // a notice from before this window opened is about something else
  const [refunding, setRefunding] = useState<{ bill: SavedBill; kind: ApprovalKind } | null>(null)
  useScanGuard(refunding === null, () => { setSearch(""); onScan() })

  const print = () => {
    if (fresh && detail) void onPrint(detail).then(refresh)
  }
  const printRefund = (refund: Refund | undefined) => {
    if (fresh && detail && refund) void onPrintRefund(detail, refund, false).then(refresh)
  }
  const startRefund = (kind: ApprovalKind) => {
    const allowed = detail && (kind === "undo" ? undoableReturn(detail) : !refundProblem(detail, kind))
    if (fresh && allowed) setRefunding({ bill: detail, kind })
  }
  // cancel isn't F7: its form opens at once, and F7 there means card
  const actions = {
    F3: () => startRefund("cancel"),
    F4: () => startRefund("undo"),
    F6: () => startRefund("return"),
    F8: onClose,
    F9: () => printRefund(detail?.refunds.at(-1)),
    F10: print,
  }
  const onKeyDown = (e: KeyboardEvent) => handleKey(e, actions, panes, () => (search ? setSearch("") : onClose()))

  if (refunding) {
    // the list is right even if the slip doesn't print, so it is refreshed before and after
    const onSaved = (refund: Refund) => void Promise.all([refresh(), onPrintRefund(refunding.bill, refund, true)]).then(refresh)
    return <RefundWindow {...refunding} returnDays={returnDays} onSaved={onSaved} onClose={() => setRefunding(null)} />
  }
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-slate-900/50" onMouseDown={keepFocus} onKeyDown={onKeyDown}>
      <div className="flex h-[86vh] w-[1120px] max-w-[95vw] flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
        <SearchBar search={search} onSearch={(text) => { panes.toList(); setSearch(text) }} onClose={onClose} />
        <div className="flex min-h-0 flex-1">
          {error && !bills && <p className="m-auto p-8 text-center text-red-600">Bills can't be shown: {error}</p>}
          <BillList bills={bills} index={index} search={search} active={!panes.itemsActive} onChoose={(i) => { panes.toList(); choose(i) }} />
          <BillDetails bill={detail} ready={fresh} panes={panes} onPrint={print} onPrintRefund={printRefund} onRefund={startRefund} />
        </div>
        {error && bills && <p className="bg-red-500 px-4 py-2 text-white">Bills can't be updated: {error}</p>}
        {notice && notice !== openedWith.current && <NoticeBar notice={notice} />}
      </div>
    </div>
  )
}

interface RefundWindowProps {
  bill: SavedBill
  kind: ApprovalKind
  returnDays: number
  onSaved: (refund: Refund) => void
  onClose: () => void
}

function RefundWindow({ kind, returnDays, ...props }: RefundWindowProps) {
  // chosen once: after it is undone it can't be found again, and the window still shows the result
  const [undoing] = useState(() => (kind === "undo" ? undoableReturn(props.bill) : null))
  if (kind !== "undo") return <RefundDialog {...props} kind={kind} returnDays={returnDays} />
  return undoing && <UndoDialog {...props} refund={undoing} />
}

function SearchBar({ search, onSearch, onClose }: { search: string; onSearch: (text: string) => void; onClose: () => void }) {
  return (
    <div className="flex items-center gap-4 border-b border-slate-200 p-4">
      <h2 className="text-xl font-semibold">Past bills</h2>
      <input autoFocus value={search} onChange={(e) => onSearch(e.target.value)} placeholder="Bill number, amount or date (15/12)"
        className="flex-1 rounded-xl border-2 border-slate-200 px-4 py-2 text-lg outline-none focus:border-brand" />
      <button onClick={onClose} className="rounded-xl border border-slate-200 px-4 py-2 hover:bg-slate-50">Close (Esc)</button>
    </div>
  )
}

function NoticeBar({ notice }: { notice: Notice }) {
  return <p className={`px-4 py-2 text-white ${notice.tone === "error" ? "bg-red-500" : "bg-emerald-600"}`}>{notice.text}</p>
}
