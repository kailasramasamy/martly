import { useRef, useState, type KeyboardEvent } from "react"
import { PAGE_ROWS } from "../../../shared/cartKeys"
import type { BillSummary } from "../../../shared/types"
import type { Notice } from "../../hooks/useBilling"
import { useBills } from "../../hooks/useBills"
import { useScanGuard } from "../../hooks/useScanGuard"
import { keepFocus } from "../../lib/focus"
import { BillDetails } from "./BillDetails"
import { BillList } from "./BillList"

interface Props {
  notice: Notice | null
  onPrint: (bill: BillSummary) => Promise<void>
  onClose: () => void
}

const MOVES: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, PageUp: -PAGE_ROWS, PageDown: PAGE_ROWS }

/** Past bills (F8): search on the left, the chosen bill on the right, F10 to print it again. */
export function BillsDialog({ notice, onPrint, onClose }: Props) {
  const [search, setSearch] = useState("")
  const { bills, index, fresh, error, detail, choose, refresh } = useBills(search)
  // a notice from before this window opened is about something else
  const openedWith = useRef(notice)
  useScanGuard(true, () => setSearch(""))

  const print = () => {
    if (fresh && detail) void onPrint(detail).then(refresh)
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key in MOVES) choose(index + MOVES[e.key])
    else if (e.key === "F10" || e.key === "F8") {
      if (!e.repeat) (e.key === "F10" ? print : onClose)()
    }
    else if (e.key !== "Escape") return
    else if (search) setSearch("")
    else onClose()
    e.preventDefault() // handled here; the cart must not act on it too
  }

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-slate-900/50" onMouseDown={keepFocus} onKeyDown={onKeyDown}>
      <div className="flex h-[86vh] w-[1120px] max-w-[95vw] flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
        <div className="flex items-center gap-4 border-b border-slate-200 p-4">
          <h2 className="text-xl font-semibold">Past bills</h2>
          <input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Bill number, amount or date (15/12)"
            className="flex-1 rounded-xl border-2 border-slate-200 px-4 py-2 text-lg outline-none focus:border-brand" />
          <button onClick={onClose} className="rounded-xl border border-slate-200 px-4 py-2 hover:bg-slate-50">Close (Esc)</button>
        </div>
        <div className="flex min-h-0 flex-1">
          {error && !bills && <p className="m-auto p-8 text-center text-red-600">Bills can't be shown: {error}</p>}
          <BillList bills={bills} index={index} search={search} onChoose={choose} />
          <BillDetails bill={detail} ready={fresh} onPrint={print} />
        </div>
        {error && bills && <p className="bg-red-500 px-4 py-2 text-white">Bills can't be updated: {error}</p>}
        {notice && notice !== openedWith.current && (
          <p className={`px-4 py-2 text-white ${notice.tone === "error" ? "bg-red-500" : "bg-emerald-600"}`}>{notice.text}</p>
        )}
      </div>
    </div>
  )
}
