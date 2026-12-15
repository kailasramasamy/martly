import { forwardRef } from "react"
import type { useScanBox } from "../hooks/useScanBox"
import { SearchResults } from "./SearchResults"

/**
 * Barcode box: the scanner types here like a keyboard and ends with Enter (exact barcode lookup).
 * Typing a name or the last digits of a barcode shows matches: ↑/↓ to choose, Enter to add, Esc to clear.
 * "6*" + scan adds 6; "6*" + Enter sets the highlighted (just scanned) item to 6, previewed in its row.
 */
interface Props {
  box: ReturnType<typeof useScanBox>
  /** "6*" + Enter goes to the highlighted cart row; with no row there's nothing to set */
  hasHighlight: boolean
}

export const ScanInput = forwardRef<HTMLInputElement, Props>(function ScanInput({ box, hasHighlight }, ref) {
  return (
    <form
      className="relative flex gap-3 border-b border-slate-200 bg-white p-4"
      onSubmit={(e) => {
        e.preventDefault()
        void box.submit()
      }}
    >
      {box.qty && <span className="self-center rounded-lg bg-amber-100 px-3 py-2 text-xl font-bold text-amber-800">{box.qty} ×</span>}
      <input
        ref={ref}
        autoFocus
        value={box.value}
        onChange={(e) => box.setValue(e.target.value)}
        onKeyDown={box.onKeyDown}
        placeholder="Scan barcode, or type a name or last digits  (F2)"
        className="flex-1 rounded-xl border-2 border-slate-200 px-4 py-3 text-xl tracking-wide outline-none focus:border-brand"
      />
      <button className="rounded-xl bg-slate-800 px-6 text-lg font-semibold text-white hover:bg-slate-700">Add</button>
      <SearchResults results={box.results} selected={box.selected} onPick={box.pick} />
      {box.pendingQty && !hasHighlight && <NothingToCount />}
    </form>
  )
})

/** A count typed before anything is scanned has no line to go to. */
function NothingToCount() {
  return (
    <div className="absolute left-4 right-4 top-full z-10 -mt-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-lg shadow-lg">
      Scan an item first, then type its quantity
    </div>
  )
}
