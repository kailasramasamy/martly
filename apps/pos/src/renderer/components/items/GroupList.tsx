import { useEffect, useRef } from "react"
import type { ItemExplorer } from "../../hooks/useItemExplorer"

/** Categories (the chosen one open, with its subcategories) or brands; Tab switches between them. */
export function GroupList({ explorer }: { explorer: ItemExplorer }) {
  const { groupBy, setGroupBy, categories, brands, groupIndex, chooseGroup, pane } = explorer
  const rows = groupBy === "category"
    ? categories.map((r) => ({ name: r.subcategory ?? r.category ?? "All categories", count: r.count, inset: r.subcategory !== null }))
    : brands.map((b) => ({ name: b.name ?? "All brands", count: b.count, inset: false }))
  const tab = (kind: "category" | "brand", label: string) => (
    <button tabIndex={-1} onClick={() => setGroupBy(kind)} className={`flex-1 py-2 text-sm font-semibold ${groupBy === kind ? "border-b-2 border-brand text-brand" : "text-slate-400 hover:text-slate-600"}`}>
      {label}{groupBy !== kind && <span className="font-normal"> (Tab)</span>}
    </button>
  )
  return (
    <div className="flex w-[290px] shrink-0 flex-col border-r border-slate-200">
      <div className="flex border-b border-slate-200">{tab("category", "Categories")}{tab("brand", "Brands")}</div>
      <ul className="min-h-0 flex-1 overflow-y-auto py-1">
        {rows.map((row, i) => <GroupRow key={i} {...row} selected={i === groupIndex} active={pane === "groups"} onClick={() => chooseGroup(i)} />)}
      </ul>
    </div>
  )
}

interface RowProps {
  name: string
  count: number
  inset: boolean
  selected: boolean
  /** The up and down keys move in this list */
  active: boolean
  onClick: () => void
}

function GroupRow({ name, count, inset, selected, active, onClick }: RowProps) {
  const row = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (selected) row.current?.scrollIntoView({ block: "nearest" })
  }, [selected])
  const look = !selected ? "hover:bg-slate-50" : active ? "bg-amber-50 font-semibold shadow-[inset_4px_0_0_#f59e0b]" : "bg-slate-100 font-semibold"
  return (
    <li ref={row} onClick={onClick} className={`flex cursor-pointer justify-between gap-2 py-1.5 pr-4 ${inset ? "pl-9 text-sm text-slate-600" : "pl-4"} ${look}`}>
      <span className="truncate">{name}</span>
      <span className="tabular-nums text-slate-400">{count}</span>
    </li>
  )
}
