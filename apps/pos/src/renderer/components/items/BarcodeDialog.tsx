import { useState } from "react"
import { barcodeProblem } from "../../../shared/barcodes"
import type { Product } from "../../../shared/types"
import { useAttempt } from "../../hooks/useAttempt"
import { pos } from "../../lib/api"
import { plainButton, primaryButton, textInput, Window } from "../Window"

interface Props {
  product: Product
  onSaved: (product: Product) => void
  onClose: () => void
}

/** A manager scans the pack to give the item its barcode; the scanner types it here and presses Enter */
export function BarcodeDialog({ product, onSaved, onClose }: Props) {
  const { busy, error, setError, attempt } = useAttempt()
  const [code, setCode] = useState("")
  const submit = () => {
    const problem = barcodeProblem(code)
    if (problem) setError(problem)
    else void attempt(async () => onSaved(await pos.setBarcode(product.id, code.trim())))
  }
  const cancel = () => {
    if (!busy) onClose()
  }
  return (
    <Window title={product.barcode ? "Change barcode" : "Add barcode"} keys={{ Escape: cancel }}>
      <form className="space-y-5 p-8" onKeyDown={(e) => { if (e.key === "Enter" && e.repeat) e.preventDefault() }} onSubmit={(e) => { e.preventDefault(); submit() }}>
        <p className="text-xl font-semibold">{product.name}</p>
        {product.barcode && <p className="text-slate-500">Now <span className="font-mono">{product.barcode}</span></p>}
        <label className="block">
          <span className="text-sm text-slate-500">Scan the pack, or type the barcode</span>
          <input autoFocus value={code} onChange={(e) => { setCode(e.target.value); setError(null) }} className={`${textInput} font-mono text-2xl`} />
        </label>
        <p className="text-slate-500">Add it in Martly too. Until then the counter keeps it, unless Martly gives the item another one.</p>
        {error && <p className="text-red-600">{error}</p>}
        <div className="flex gap-3">
          <button type="button" tabIndex={-1} disabled={busy} onClick={cancel} className={plainButton}>Cancel (Esc)</button>
          <button tabIndex={-1} disabled={busy} className={`${primaryButton} flex-1`}>Save (Enter)</button>
        </div>
      </form>
    </Window>
  )
}
