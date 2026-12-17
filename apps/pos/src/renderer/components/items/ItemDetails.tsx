import { useState } from "react"
import { taxLabel, type Item } from "../../../shared/items"
import { formatRupees } from "../../../shared/billing"
import { isAboveMrp } from "../../../shared/mrp"
import { largeImageSrc } from "../../../shared/thumbnails"
import { qtyText, rateText } from "../../../shared/weight"
import { WeightTag } from "../weight/WeightTag"
import { useItemSales } from "../../hooks/useItems"
import type { FixWhat } from "./fixes"

const FOOD_LABEL: Record<string, string> = { VEG: "Veg", VEGAN: "Vegan", EGG: "Contains egg", NON_VEG: "Non-veg" }

interface Props {
  item: Item
  ready: boolean
  /** How many are on the bill already */
  onBill: number
  /** Null where items aren't billed, as in Item checks */
  onAdd: (() => void) | null
  /** Only for managers */
  onFix: ((what: FixWhat) => () => void) | null
}

const managerButton = "rounded-xl border border-slate-300 px-2 py-2 text-sm hover:bg-slate-50 disabled:text-slate-300"

/** The highlighted item: photo to check against the pack, price, tax and what this counter has sold of it. */
export function ItemDetails({ item, ready, onBill, onAdd, onFix }: Props) {
  const [missing, setMissing] = useState(false)
  const sales = useItemSales(item.id)
  return (
    <div className="flex w-[360px] shrink-0 flex-col border-l border-slate-200">
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {missing ? (
          <div className="flex h-[130px] items-center justify-center rounded-xl bg-slate-100 text-slate-400">No photo on this counter</div>
        ) : (
          <img src={largeImageSrc(item.id)} alt="" onError={() => setMissing(true)} className="h-[130px] w-full object-contain" />
        )}
        <h3 className="mt-3 text-lg font-semibold">{item.name}</h3>
        {item.nameTa && <p className="text-slate-500">{item.nameTa}</p>}
        <p className="mt-1 text-3xl font-bold tabular-nums">₹{rateText(item)}</p>
        <WeightTag product={item} />
        <dl className="mt-2 space-y-1 text-sm">
          {!item.byWeight && <Fact label="MRP" value={item.mrpPaise === null ? "Not set" : `₹${formatRupees(item.mrpPaise)}${isAboveMrp(item) ? ", below the price" : ""}`} warn={isAboveMrp(item)} />}
          {item.second && <Fact label="Other packs" value={`MRP ₹${formatRupees(item.second.mrpPaise)}, sells at ₹${formatRupees(item.second.pricePaise)}`} />}
          <Fact label={item.extraBarcodes.length > 0 ? "Barcodes" : "Barcode"} value={[item.barcode, ...item.extraBarcodes].filter(Boolean).join(", ") || "None"} />
          <Fact label="Tax" value={taxLabel(item)} warn={item.gstRate === null} />
          <Fact label="Category" value={`${item.category} › ${item.subcategory}`} />
          <Fact label="Brand" value={item.brand ?? "None"} />
          {item.food && <Fact label="Food" value={FOOD_LABEL[item.food] ?? item.food} />}
          <Fact label="Sold today" value={sales ? qtyText(item, sales.today) : "—"} />
          <Fact label="Last 7 days" value={sales ? qtyText(item, sales.week) : "—"} />
        </dl>
        <p className="mt-2 text-xs text-slate-400">Sales are for this counter only.</p>
        {!item.stocked && <p className="mt-3 rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-900">On Martly's list, but not confirmed as sold at this shop.</p>}
      </div>
      <div className="space-y-2 border-t border-slate-200 p-4 empty:hidden">
        {onBill > 0 && <p className="text-center font-medium text-emerald-700">{qtyText(item, onBill)} on the bill</p>}
        {onAdd && (
          <button tabIndex={-1} disabled={!ready} onClick={onAdd} className="w-full rounded-xl bg-brand py-3 text-lg font-bold text-white hover:bg-brand-dark disabled:bg-slate-300">
            Add to bill (Enter)
          </button>
        )}
        {onFix && <FixButtons item={item} ready={ready} onFix={onFix} />}
      </div>
    </div>
  )
}

/** The manager's buttons; an item sold by weight has only its price per kilo */
function FixButtons({ item, ready, onFix }: { item: Item; ready: boolean; onFix: (what: FixWhat) => () => void }) {
  const button = (what: FixWhat, label: string) => <button tabIndex={-1} disabled={!ready} onClick={onFix(what)} className={managerButton}>{label}</button>
  return (
    <div className="grid grid-cols-2 gap-2">
      {!item.byWeight && button("price", "Change price (F2)")}
      {button("barcode", `${item.barcode ? "Barcodes" : "Add barcode"} (F8)`)}
      {!item.byWeight && button("second", `${item.second ? "Second MRP" : "Add second MRP"} (F4)`)}
      {button("kilo", `${item.byWeight ? "Change price per kg" : "Sell by weight"} (F3)`)}
    </div>
  )
}

function Fact({ label, value, warn = false }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="shrink-0 text-slate-400">{label}</dt>
      <dd className={`text-right ${warn ? "font-semibold text-red-600" : ""}`}>{value}</dd>
    </div>
  )
}
