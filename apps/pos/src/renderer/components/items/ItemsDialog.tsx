import { useEffect, useRef, useState, type KeyboardEvent } from "react"
import { itemId } from "../../../shared/mrp"
import type { Item } from "../../../shared/items"
import type { CartLine, Product } from "../../../shared/types"
import type { Notice } from "../../hooks/useBilling"
import { useItemExplorer } from "../../hooks/useItemExplorer"
import { useScanGuard } from "../../hooks/useScanGuard"
import { keepFocus } from "../../lib/focus"
import { SecondPriceDialog } from "../mrp/SecondPriceDialog"
import { KgPriceDialog } from "../weight/KgPriceDialog"
import { FilterBar } from "./FilterBar"
import { GroupList } from "./GroupList"
import { ItemDetails } from "./ItemDetails"
import { ItemList } from "./ItemList"

interface Props {
  lines: CartLine[]
  notice: Notice | null
  isManager: boolean
  /** A question about an item is on top */
  covered: boolean
  onAdd: (product: Product) => void
  onPriceChanged: () => void
  onClose: () => void
}

/** Every item in the shop (F5): browse by category or brand, scan to see a price, Enter to put it on the bill. */
export function ItemsDialog({ lines, notice, isManager, covered, onAdd, onPriceChanged, onClose }: Props) {
  const explorer = useItemExplorer()
  const { text, setText, pane, setPane, fresh, error, selected, undo, onKey } = explorer
  const box = useRef<HTMLInputElement>(null)
  // a notice from before this window opened is about something else
  const openedWith = useRef(notice)
  // a scan here shows the item and never bills it; left selected, so the next one replaces it
  const [pricing, setPricing] = useState<{ item: Item; what: "kilo" | "second" } | null>(null)
  const idle = !covered && !pricing
  useEffect(() => {
    if (idle) box.current?.focus()
  }, [idle])
  useScanGuard(idle, (code) => {
    setText(code, true)
    requestAnimationFrame(() => box.current?.select())
  })

  const add = () => {
    if (fresh && selected) onAdd(selected)
  }
  const openPrice = (what: "kilo" | "second") => () => {
    if (isManager && fresh && selected && (what === "kilo" || !selected.byWeight)) setPricing({ item: selected, what })
  }
  const priced = (product: Product) => {
    explorer.update(product)
    onPriceChanged()
    setPricing(null)
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    if (e.key === "Enter") {
      if (!e.repeat) (pane === "items" ? add : () => setPane("items"))()
    } else if (e.key === "Escape") {
      if (!undo()) onClose()
    } else if (e.key === "F5") {
      if (!e.repeat) onClose()
    } else if (e.key === "F3" || e.key === "F4") {
      if (!e.repeat) openPrice(e.key === "F3" ? "kilo" : "second")()
    } else if (!onKey(e)) return
    e.preventDefault() // handled here; the cart must not act on it too
  }

  return (
    <>
    <div inert={!idle} className="fixed inset-0 z-20 flex items-center justify-center bg-slate-900/50" onMouseDown={keepFocus} onKeyDown={onKeyDown}>
      <div className="flex h-[92vh] w-[96vw] max-w-[1500px] flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
        <div className="flex items-center gap-4 border-b border-slate-200 p-4">
          <h2 className="text-xl font-semibold">Items</h2>
          <input ref={box} autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Name, brand or barcode, or scan to see the price"
            className="flex-1 rounded-xl border-2 border-slate-200 px-4 py-2 text-lg outline-none focus:border-brand" />
          <button tabIndex={-1} onClick={onClose} className="rounded-xl border border-slate-200 px-4 py-2 hover:bg-slate-50">Close (F5)</button>
        </div>
        <FilterBar filters={explorer.filters} onFilter={explorer.filter} />
        <div className="flex min-h-0 flex-1">
          <GroupList explorer={explorer} />
          <ItemList explorer={explorer} />
          {selected && <ItemDetails key={`${selected.id}${selected.byWeight}`} item={selected} ready={fresh} onBill={lines.filter((l) => itemId(l.product.id) === selected.id).reduce((sum, l) => sum + l.qty, 0)} onAdd={add} onKgPrice={isManager ? openPrice("kilo") : null} onSecondPrice={isManager ? openPrice("second") : null} />}
        </div>
        {error && <p className="bg-red-500 px-4 py-2 text-white">Items can't be shown: {error}</p>}
        {notice?.tone === "error" && notice !== openedWith.current && <p className="bg-red-500 px-4 py-2 text-white">{notice.text}</p>}
        <p className="border-t border-slate-200 px-4 py-2 text-center text-sm text-slate-500">
          ← → change list · ↑ ↓ move · PgUp PgDn faster · Tab categories or brands · {pane === "items" ? "Enter add to bill" : "Enter go to the items"} · Esc undo, then close
        </p>
      </div>
    </div>
    {pricing?.what === "kilo" && <KgPriceDialog product={pricing.item} onSaved={priced} onClose={() => setPricing(null)} />}
    {pricing?.what === "second" && <SecondPriceDialog product={pricing.item} onSaved={priced} onClose={() => setPricing(null)} />}
    </>
  )
}
