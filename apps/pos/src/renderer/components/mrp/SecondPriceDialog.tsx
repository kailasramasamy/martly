import { useState, type KeyboardEvent } from "react"
import { formatRupees } from "../../../shared/billing"
import { parseCash } from "../../../shared/cash"
import { secondPriceProblem, type SecondPrice } from "../../../shared/mrp"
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

const rupees = (paise: number | undefined) => (paise === undefined ? "" : formatRupees(paise))

/** A manager gives an item a second MRP and price while old and new packs are both on the shelf; F4 takes it away. */
export function SecondPriceDialog({ product, onSaved, onClose }: Props) {
  const { busy, error, setError, attempt } = useAttempt()
  const [mrp, setMrp] = useState(rupees(product.second?.mrpPaise))
  const [price, setPrice] = useState(rupees(product.second?.pricePaise))
  useScanGuard(true, () => {
    // the scan typed its digits into one of them
    setMrp(rupees(product.second?.mrpPaise))
    setPrice(rupees(product.second?.pricePaise))
    setError("Scan not used. Type the MRP and price, then press Enter")
  })
  const save = (second: SecondPrice | null) => void attempt(async () => onSaved(await pos.setSecondPrice(product.id, second)))
  const submit = () => {
    const second = { mrpPaise: parseCash(mrp) ?? 0, pricePaise: parseCash(price || mrp) ?? 0 } // sold at the MRP unless a price is typed
    const problem = secondPriceProblem(product, second)
    if (problem) setError(problem)
    else save(second)
  }
  const cancel = () => {
    if (!busy) onClose()
  }
  const takeAway = () => {
    if (product.second) save(null)
  }
  const input = (value: string, onChange: (text: string) => void, autoFocus = false) => (
    <input autoFocus={autoFocus} inputMode="decimal" value={value} onFocus={(e) => e.target.select()} onChange={(e) => { onChange(e.target.value); setError(null) }} className={`${textInput} text-2xl font-bold tabular-nums`} />
  )
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && e.repeat) e.preventDefault()
  }
  return (
    <Window title={product.second ? "Two MRPs" : "Add a second MRP"} keys={{ Escape: cancel, F4: takeAway }}>
      <form className="space-y-5 p-8" onKeyDown={onKeyDown} onSubmit={(e) => { e.preventDefault(); submit() }}>
        <div>
          <p className="text-xl font-semibold">{product.name}</p>
          <p className="text-slate-500">In the list: {product.mrpPaise === null ? "no MRP" : `MRP ₹${formatRupees(product.mrpPaise)}`}, sells at ₹{formatRupees(product.pricePaise)}</p>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <label className="block"><span className="text-sm text-slate-500">MRP on the other packs (₹)</span>{input(mrp, setMrp, true)}</label>
          <label className="block"><span className="text-sm text-slate-500">Their price (₹), if it's less (Tab)</span>{input(price, setPrice)}</label>
        </div>
        <p className="text-slate-500">On a scan the cashier is asked which MRP is on the pack. Take it away when those packs are gone.</p>
        {error && <p className="text-red-600">{error}</p>}
        {product.second && <button type="button" tabIndex={-1} disabled={busy} onClick={takeAway} className={`${plainButton} w-full`}>Take the second MRP away (F4)</button>}
        <div className="flex gap-3">
          <button type="button" tabIndex={-1} disabled={busy} onClick={cancel} className={plainButton}>Cancel (Esc)</button>
          <button tabIndex={-1} disabled={busy} className={`${primaryButton} flex-1`}>Save (Enter)</button>
        </div>
      </form>
    </Window>
  )
}
