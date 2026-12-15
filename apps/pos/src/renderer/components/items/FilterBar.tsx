import { FOODS, MISSING, nextKey, NO_FILTERS, PRICES, type ItemFilters } from "../../../shared/items"

interface Props {
  filters: ItemFilters
  onFilter: (change: Partial<ItemFilters>) => void
}

/** One button and key per filter; each press goes to the next choice. What's chosen on the left shows here too. */
export function FilterBar({ filters, onFilter }: Props) {
  const { food, price, missing, stockedOnly, category, subcategory, brand } = filters
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2 text-sm">
      <Choice on={food !== NO_FILTERS.food} label={`${FOODS[food]} (F6)`} onClick={() => onFilter({ food: nextKey(FOODS, food) })} />
      <Choice on={price !== NO_FILTERS.price} label={`${PRICES[price].label} (F7)`} onClick={() => onFilter({ price: nextKey(PRICES, price) })} />
      <Choice on={missing !== NO_FILTERS.missing} label={`${MISSING[missing]} (F8)`} onClick={() => onFilter({ missing: nextKey(MISSING, missing) })} />
      <Choice on={!stockedOnly} label={`${stockedOnly ? "Sold at this shop" : "All of Martly's list"} (F9)`} onClick={() => onFilter({ stockedOnly: !stockedOnly })} />
      <span className="flex-1" />
      {category && <Choice on label={`${subcategory ? `${category} › ${subcategory}` : category} ✕`} onClick={() => onFilter({ category: null, subcategory: null })} />}
      {brand && <Choice on label={`${brand} ✕`} onClick={() => onFilter({ brand: null })} />}
    </div>
  )
}

function Choice({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button tabIndex={-1} onClick={onClick} className={`rounded-lg px-3 py-1.5 ${on ? "bg-brand font-semibold text-white" : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"}`}>
      {label}
    </button>
  )
}
