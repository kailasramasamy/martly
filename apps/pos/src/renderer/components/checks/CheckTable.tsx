import { useEffect, useRef } from "react"
import { formatRupees } from "../../../shared/billing"
import type { CheckedItem, CheckedItems, ItemCheck } from "../../../shared/itemChecks"
import { Thumb } from "../Thumb"

const money = (paise: number | null) => (paise === null ? "—" : `₹${formatRupees(paise)}`)
const when = (at: string) => new Date(at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })

interface Props {
  check: ItemCheck
  list: CheckedItems
  index: number
  /** ↑ ↓ move here */
  active: boolean
  onPick: (index: number) => void
}

/** One item checks list; the lists of changes also show what it was, who and when */
export function CheckTable({ check, list, index, active, onPick }: Props) {
  if (list.total === 0) return <p className="p-12 text-center text-slate-500">Nothing to fix here</p>
  const changes = check === "changed" || check === "coded"
  return (
    <>
      {list.total > list.items.length && <p className="py-2 text-sm text-slate-500">The first {list.items.length} of {list.total}</p>}
      <table className="w-full text-left">
        <thead className="text-sm text-slate-500">
          <tr>
            <th className="py-2 font-normal" colSpan={2}>Item</th>
            <th className="py-2 font-normal">Barcode</th>
            {check === "changed" && <th className="py-2 pr-4 text-right font-normal">Was</th>}
            <th className="py-2 pr-4 text-right font-normal">Price</th>
            <th className="py-2 text-right font-normal">MRP</th>
            {changes && <th className="py-2 pl-6 font-normal">Changed by</th>}
          </tr>
        </thead>
        <tbody>{list.items.map((item, i) => <Row key={item.id} item={item} check={check} picked={i === index} active={active} onPick={() => onPick(i)} />)}</tbody>
      </table>
    </>
  )
}

function Row({ item, check, picked, active, onPick }: { item: CheckedItem; check: ItemCheck; picked: boolean; active: boolean; onPick: () => void }) {
  const row = useRef<HTMLTableRowElement>(null)
  useEffect(() => {
    if (picked) row.current?.scrollIntoView({ block: "nearest" })
  }, [picked])
  const was = item.change?.was
  return (
    <tr ref={row} onClick={onPick} className={`cursor-pointer border-t border-slate-100 ${!picked ? "hover:bg-slate-50" : active ? "bg-amber-50 outline-2 -outline-offset-2 outline-amber-400" : "bg-slate-100"}`}>
      <td className="w-12 py-2 pl-2"><Thumb productId={item.id} size={40} /></td>
      <td className="min-w-[200px] py-2 pr-4">{item.name}</td>
      <td className="py-2 pr-4 font-mono text-sm text-slate-600">
        {check === "coded" && was && <span className="mr-2 text-slate-400 line-through">{was}</span>}
        {item.barcode ?? "—"}
        {item.extraBarcodes.map((code) => <span key={code} className="block">{code}</span>)}
      </td>
      {check === "changed" && <td className="whitespace-nowrap py-2 pr-4 text-right tabular-nums text-slate-500 line-through">{was ?? "—"}</td>}
      <td className="whitespace-nowrap py-2 pr-4 text-right font-semibold tabular-nums">{money(item.pricePaise)}</td>
      <td className="whitespace-nowrap py-2 text-right tabular-nums">{money(item.mrpPaise)}</td>
      {item.change && <td className="whitespace-nowrap py-2 pl-6 text-sm">{item.change.staffName}<span className="block text-slate-500">{when(item.change.at)}</span></td>}
    </tr>
  )
}
