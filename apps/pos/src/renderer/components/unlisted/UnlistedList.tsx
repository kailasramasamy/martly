import { useEffect, useRef, useState } from "react"
import { formatRupees } from "../../../shared/billing"
import { ipcErrorMessage } from "../../../shared/errors"
import type { UnlistedItem } from "../../../shared/unlisted"
import { pos } from "../../lib/api"
import { plainButton, Window } from "../Window"

const priceText = ({ lowPaise, highPaise }: UnlistedItem) => `₹${formatRupees(lowPaise)}${lowPaise === highPaise ? "" : ` to ₹${formatRupees(highPaise)}`}`
const dayText = (at: string) => new Date(at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })

/** What was billed at a typed price, for a manager to add to Martly. An item leaves the list once its barcode is there. */
export function UnlistedList({ onClose }: { onClose: () => void }) {
  const [items, setItems] = useState<UnlistedItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const body = useRef<HTMLDivElement>(null)
  useEffect(() => {
    body.current?.focus() // ↑ ↓ scroll what has focus
    void pos.listUnlisted().then(setItems, (err: unknown) => setError(ipcErrorMessage(err)))
  }, [])
  return (
    <Window title="Items to add to the list" width="w-[960px]" keys={{ Escape: onClose }}>
      <div ref={body} tabIndex={-1} className="min-h-[300px] flex-1 overflow-y-auto px-8 py-5 outline-none">
        {error && <p className="text-red-600">The list can't be shown: {error}</p>}
        {items?.length === 0 && <p className="p-12 text-center text-slate-500">Every item sold on this counter is in the list</p>}
        {items && items.length > 0 && <Items items={items} />}
      </div>
      <div className="flex items-center justify-between border-t border-slate-200 px-8 py-4">
        <span className="text-sm text-slate-500">Add these in Martly with their barcode. They leave this list once the counter has them.</span>
        <button tabIndex={-1} onClick={onClose} className={plainButton}>Close (Esc)</button>
      </div>
    </Window>
  )
}

function Items({ items }: { items: UnlistedItem[] }) {
  return (
    <table className="w-full text-left">
      <thead className="text-sm text-slate-500">
        <tr>
          <th className="py-2 font-normal">Barcode</th>
          <th className="py-2 font-normal">Name</th>
          <th className="py-2 text-right font-normal">Price typed</th>
          <th className="py-2 text-right font-normal">Sold</th>
          <th className="py-2 text-right font-normal">Last sold</th>
        </tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr key={item.barcode} className="border-t border-slate-100">
            <td className="py-2.5 pr-4 font-mono">{item.barcode}</td>
            <td className="py-2.5 pr-4">{item.name}</td>
            <td className="whitespace-nowrap py-2.5 pr-4 text-right tabular-nums">{priceText(item)}</td>
            <td className="py-2.5 pr-4 text-right tabular-nums">{item.qty}</td>
            <td className="whitespace-nowrap py-2.5 text-right">{dayText(item.lastSoldAt)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
