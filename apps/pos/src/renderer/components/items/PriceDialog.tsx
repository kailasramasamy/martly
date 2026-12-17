import { useState } from "react"
import { formatRupees } from "../../../shared/billing"
import { parseCash } from "../../../shared/cash"
import { priceProblem } from "../../../shared/mrp"
import type { Product } from "../../../shared/types"
import { useAttempt } from "../../hooks/useAttempt"
import { useScanGuard } from "../../hooks/useScanGuard"
import { pos } from "../../lib/api"
import { plainButton, primaryButton, textInput, Window } from "../Window"

interface Props {
  product: Product
  onSaved: (product: Product) => void
  onClose: () => void
}

const rupees = (paise: number | null) => (paise === null ? "" : formatRupees(paise))

/** A manager changes an item's price and MRP on the counter, until prices come from Martly by themselves. */
export function PriceDialog({ product, onSaved, onClose }: Props) {
  const { busy, error, setError, attempt } = useAttempt()
  const [price, setPrice] = useState(rupees(product.pricePaise))
  const [mrp, setMrp] = useState(rupees(product.mrpPaise))
  useScanGuard(true, () => {
    // the scan typed its digits into one of them
    setPrice(rupees(product.pricePaise))
    setMrp(rupees(product.mrpPaise))
    setError("Scan not used. Type the price and MRP, then press Enter")
  })
  const submit = () => {
    const next = { pricePaise: parseCash(price) ?? 0, mrpPaise: mrp.trim() === "" ? null : (parseCash(mrp) ?? 0) }
    const problem = priceProblem(product, next)
    if (problem) setError(problem)
    else void attempt(async () => onSaved(await pos.setPrice(product.id, next)))
  }
  const cancel = () => {
    if (!busy) onClose()
  }
  const input = (value: string, onChange: (text: string) => void, autoFocus = false) => (
    <input autoFocus={autoFocus} inputMode="decimal" value={value} onFocus={(e) => e.target.select()} onChange={(e) => { onChange(e.target.value); setError(null) }} className={`${textInput} text-2xl font-bold tabular-nums`} />
  )
  return (
    <Window title="Change price" keys={{ Escape: cancel }}>
      <form className="space-y-5 p-8" onKeyDown={(e) => { if (e.key === "Enter" && e.repeat) e.preventDefault() }} onSubmit={(e) => { e.preventDefault(); submit() }}>
        <p className="text-xl font-semibold">{product.name}</p>
        <div className="grid grid-cols-2 gap-4">
          <label className="block"><span className="text-sm text-slate-500">Price (₹), with GST</span>{input(price, setPrice, true)}</label>
          <label className="block"><span className="text-sm text-slate-500">MRP (₹), empty if none (Tab)</span>{input(mrp, setMrp)}</label>
        </div>
        <p className="text-slate-500">Change it in Martly too: the next item list from Martly puts Martly's price back.</p>
        {error && <p className="text-red-600">{error}</p>}
        <div className="flex gap-3">
          <button type="button" tabIndex={-1} disabled={busy} onClick={cancel} className={plainButton}>Cancel (Esc)</button>
          <button tabIndex={-1} disabled={busy} className={`${primaryButton} flex-1`}>Save (Enter)</button>
        </div>
      </form>
    </Window>
  )
}
