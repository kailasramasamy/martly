import { useState } from "react"
import { formatRupees } from "../../../shared/billing"
import { parseCash } from "../../../shared/cash"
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

/** A manager sells an item by weight by typing its price for a kilo, or by the piece again (F3). */
export function KgPriceDialog({ product, onSaved, onClose }: Props) {
  const { busy, error, setError, attempt } = useAttempt()
  const [price, setPrice] = useState(product.byWeight ? formatRupees(product.pricePaise) : "")
  useScanGuard(true, () => {
    setPrice("") // the scan typed its digits here
    setError("Type the price of one kilo, then press Enter")
  })
  const save = (pricePaise: number | null) => void attempt(async () => onSaved(await pos.setKgPrice(product.id, pricePaise)))
  const submit = () => {
    const pricePaise = parseCash(price)
    if (pricePaise === null || pricePaise <= 0) setError("Type the price of one kilo, e.g. 40")
    else save(pricePaise)
  }
  const cancel = () => {
    if (!busy) onClose()
  }
  const byPiece = () => {
    if (product.byWeight) save(null)
  }
  return (
    <Window title={product.byWeight ? "Sold by weight" : "Sell this item by weight?"} keys={{ Escape: cancel, F3: byPiece }}>
      <form className="space-y-5 p-8" onKeyDown={(e) => { if (e.key === "Enter" && e.repeat) e.preventDefault() }} onSubmit={(e) => { e.preventDefault(); submit() }}>
        <p className="text-xl font-semibold">{product.name}</p>
        <label className="block">
          <span className="text-sm text-slate-500">Price of one kilo (₹), with GST</span>
          <input autoFocus inputMode="decimal" value={price} onFocus={(e) => e.target.select()} onChange={(e) => { setPrice(e.target.value); setError(null) }} className={`${textInput} text-3xl font-bold tabular-nums`} />
        </label>
        <p className="text-slate-500">The cashier is then asked for the weight. Loading the shop's list again keeps this price.</p>
        {error && <p className="text-red-600">{error}</p>}
        {product.byWeight && <button type="button" tabIndex={-1} disabled={busy} onClick={byPiece} className={`${plainButton} w-full`}>Sell it by the piece again (F3)</button>}
        <div className="flex gap-3">
          <button type="button" tabIndex={-1} disabled={busy} onClick={cancel} className={plainButton}>Cancel (Esc)</button>
          <button tabIndex={-1} disabled={busy} className={`${primaryButton} flex-1`}>{product.byWeight ? "Save price" : "Sell by weight"} (Enter)</button>
        </div>
      </form>
    </Window>
  )
}
