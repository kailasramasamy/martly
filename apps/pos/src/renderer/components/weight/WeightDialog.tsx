import { useState } from "react"
import { formatRupees } from "../../../shared/billing"
import type { Product } from "../../../shared/types"
import { amountPaise, kilosText, parseKilos, rateText } from "../../../shared/weight"
import { useScanGuard } from "../../hooks/useScanGuard"
import { plainButton, primaryButton, textInput, Window } from "../Window"

interface Props {
  product: Product
  title: string
  /** More about this weighing, e.g. what is on the bill already */
  note?: string
  /** The weight to change, selected so typing replaces it */
  grams?: number
  submitLabel: string
  /** Why this weight can't be taken, or null when it was */
  onWeight: (grams: number) => string | null
  onClose: () => void
}

/** Asks for a weight in kilos: type it, then Enter. */
export function WeightDialog({ product, title, note, grams, submitLabel, onWeight, onClose }: Props) {
  const [text, setText] = useState(grams ? (grams / 1000).toFixed(3) : "")
  const [error, setError] = useState<string | null>(null)
  useScanGuard(true, () => {
    setText("") // the scan typed its digits here
    setError("Scan not added. Type this weight first, then scan again")
  })
  const typed = parseKilos(text)
  const save = () => setError(typeof typed === "string" ? typed : onWeight(typed))
  return (
    <Window title={title} keys={{ Escape: onClose }}>
      <form className="space-y-5 p-8" onKeyDown={(e) => { if (e.key === "Enter" && e.repeat) e.preventDefault() }} onSubmit={(e) => { e.preventDefault(); save() }}>
        <div>
          <p className="text-xl font-semibold">{product.name}</p>
          <p className="text-slate-500">₹{rateText(product)}{note && ` · ${note}`}</p>
        </div>
        <label className="block">
          <span className="text-sm text-slate-500">Weight in kilos, e.g. 0.750 for 750 grams</span>
          <input autoFocus inputMode="decimal" value={text} onFocus={(e) => e.target.select()} onChange={(e) => { setText(e.target.value); setError(null) }} className={`${textInput} text-3xl font-bold tabular-nums`} />
        </label>
        <p data-amount className="text-2xl font-bold tabular-nums">{typeof typed === "number" ? `${kilosText(typed)} = ₹${formatRupees(amountPaise(product, typed))}` : " "}</p>
        {error && <p className="text-red-600">{error}</p>}
        <div className="flex gap-3">
          <button type="button" tabIndex={-1} onClick={onClose} className={plainButton}>Cancel (Esc)</button>
          <button tabIndex={-1} className={`${primaryButton} flex-1`}>{submitLabel} (Enter)</button>
        </div>
      </form>
    </Window>
  )
}
