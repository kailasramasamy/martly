import { formatRupees } from "../../shared/billing"
import type { Product } from "../../shared/types"
import { Thumb } from "./Thumb"

interface Props {
  results: Product[]
  selected: number
  onPick: (product: Product) => void
}

export function SearchResults({ results, selected, onPick }: Props) {
  if (results.length === 0) return null
  return (
    <ul className="absolute left-4 right-4 top-full z-10 -mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
      {results.map((p, i) => (
        <li
          key={p.id}
          // mousedown, not click: picking must happen before the input loses focus
          onMouseDown={(e) => {
            e.preventDefault()
            onPick(p)
          }}
          className={`flex cursor-pointer items-center gap-4 px-4 py-2.5 ${i === selected ? "bg-brand/10" : "hover:bg-slate-50"}`}
        >
          <Thumb productId={p.id} size={40} />
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{p.name}</div>
            {p.nameTa && <div className="truncate text-sm text-slate-500">{p.nameTa}</div>}
          </div>
          <span className="font-mono text-sm text-slate-400">{p.barcode ?? "No barcode"}</span>
          <span className="w-20 text-right font-semibold tabular-nums">₹{formatRupees(p.pricePaise)}</span>
        </li>
      ))}
    </ul>
  )
}
