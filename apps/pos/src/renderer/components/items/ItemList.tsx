import { memo, useEffect, useRef } from "react"
import { isAboveMrp } from "../../../shared/mrp"
import { taxLabel, type Item } from "../../../shared/items"
import { rateText } from "../../../shared/weight"
import { formatRupees } from "../../../shared/billing"
import type { ItemExplorer } from "../../hooks/useItemExplorer"
import { Thumb } from "../Thumb"
import { WeightTag } from "../weight/WeightTag"

export function ItemList({ explorer }: { explorer: ItemExplorer }) {
  const { results, items, index, pane, chooseItem, scanned, text } = explorer
  if (!results) return <div className="flex-1" />
  if (items.length === 0) return <p className="flex-1 p-10 text-center text-slate-400">{scanned ? `No item has the barcode "${text}"` : "No items match. Esc clears the search, then the filters."}</p>
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <p className="border-b border-slate-200 px-4 py-2 text-sm text-slate-500">
        {results.total.toLocaleString("en-IN")} {results.total === 1 ? "item" : "items"}
        {results.total > items.length && `, showing the first ${items.length}. Search or choose a category to see the rest.`}
      </p>
      <ul className="min-h-0 flex-1 overflow-y-auto">
        {items.map((item, i) => (
          <ItemRow key={item.id} item={item} look={i !== index ? "other" : pane === "items" ? "active" : "chosen"} onClick={() => chooseItem(i)} />
        ))}
      </ul>
    </div>
  )
}

interface RowProps {
  item: Item
  look: "other" | "chosen" | "active"
  onClick: () => void
}

const LOOKS = { other: "hover:bg-slate-50", chosen: "bg-slate-100", active: "bg-amber-50 shadow-[inset_4px_0_0_#f59e0b]" }

// up to 200 rows with photos: only the two whose look changes are drawn again as the highlight moves
const ItemRow = memo(function ItemRow({ item, look, onClick }: RowProps) {
  const row = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (look !== "other") row.current?.scrollIntoView({ block: "nearest" })
  }, [look])
  return (
    <li ref={row} onClick={onClick} className={`flex cursor-pointer items-center gap-3 border-b border-slate-100 px-4 py-2 ${LOOKS[look]}`}>
      <Thumb productId={item.id} size={40} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 font-medium"><span className="truncate">{item.name}</span><WeightTag product={item} /></div>
        <div className="flex gap-3 text-sm text-slate-400">
          <span className="font-mono">{item.barcode ?? "No barcode"}</span>
          {/* always, when known: the shelf price is checked against it */}
          {item.mrpPaise !== null && <span className={isAboveMrp(item) ? "text-red-600" : ""}>MRP ₹{formatRupees(item.mrpPaise)}{item.second && ` and ₹${formatRupees(item.second.mrpPaise)}`}{isAboveMrp(item) && ", below the price"}</span>}
          {item.gstRate === null && <span className="text-red-600">{taxLabel(item)}</span>}
        </div>
      </div>
      <span className="font-semibold tabular-nums">₹{rateText(item)}</span>
    </li>
  )
}, (before, after) => before.item === after.item && before.look === after.look)
