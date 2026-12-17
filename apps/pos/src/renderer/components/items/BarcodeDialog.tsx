import { useCallback, useEffect, useState } from "react"
import { ipcErrorMessage } from "../../../shared/errors"
import { barcodeProblem } from "../../../shared/barcodes"
import type { ItemBarcode } from "../../../shared/itemChecks"
import type { Item } from "../../../shared/items"
import type { Product } from "../../../shared/types"
import { useAttempt } from "../../hooks/useAttempt"
import { pos } from "../../lib/api"
import { plainButton, primaryButton, textInput, Window } from "../Window"

interface Props {
  product: Product
  onSaved: (item: Item) => void
  onClose: () => void
}

/**
 * An item's barcodes (F8): scan a pack to add its barcode (the scanner types it and presses Enter);
 * ↑ ↓ and Delete, twice, remove one added here by mistake. Esc closes.
 */
export function BarcodeDialog({ product, onSaved, onClose }: Props) {
  const { busy, error, setError, attempt } = useAttempt()
  const [code, setCode] = useState("")
  const list = useBarcodeList(product.id, setError)
  const saved = async (item: Item) => {
    await list.reload()
    setCode("")
    onSaved(item)
  }
  const add = () => {
    const problem = barcodeProblem(code)
    if (problem) setError(problem)
    else void attempt(async () => saved(await pos.addBarcode(product.id, code.trim())))
  }
  // Delete twice: once to choose, once to be sure; never while a barcode is being typed
  const remove = () => {
    const chosen = list.codes[list.index] as ItemBarcode | undefined
    if (!chosen || code !== "") return
    if (!list.removing) return list.setRemoving(true)
    list.setRemoving(false)
    void attempt(async () => saved(await pos.removeBarcode(product.id, chosen.barcode)))
  }
  const close = () => {
    if (!busy) onClose()
  }
  return (
    <Window title="Barcodes" width="w-[620px]" keys={{ Escape: close, ArrowUp: () => list.move(-1), ArrowDown: () => list.move(1), Delete: remove }}>
      <form className="space-y-4 p-8" onKeyDown={(e) => { if (e.key === "Enter" && e.repeat) e.preventDefault() }} onSubmit={(e) => { e.preventDefault(); add() }}>
        <p className="text-xl font-semibold">{product.name}</p>
        <CodeList codes={list.codes} index={list.index} removing={list.removing} />
        <label className="block">
          <span className="text-sm text-slate-500">Scan a pack, or type its barcode, to add it</span>
          <input autoFocus value={code} onChange={(e) => { setCode(e.target.value); setError(null); list.setRemoving(false) }} className={`${textInput} font-mono text-2xl`} />
        </label>
        <p className="text-sm text-slate-500">Add them in Martly too. Until then the counter keeps them.</p>
        {error && <p className="text-red-600">{error}</p>}
        <div className="flex gap-3">
          <button type="button" tabIndex={-1} disabled={busy} onClick={close} className={plainButton}>Done (Esc)</button>
          <button tabIndex={-1} disabled={busy || code.trim() === ""} className={`${primaryButton} flex-1`}>Add (Enter)</button>
        </div>
      </form>
    </Window>
  )
}

/** The item's barcodes as they are now, the highlighted one, and whether Delete was pressed once on it */
function useBarcodeList(productId: string, setError: (text: string) => void) {
  const [codes, setCodes] = useState<ItemBarcode[]>([])
  const [index, setIndex] = useState(0)
  const [removing, setRemoving] = useState(false)
  const reload = useCallback(async () => {
    const next = await pos.itemBarcodes(productId)
    setCodes(next)
    setIndex((i) => Math.max(0, Math.min(i, next.length - 1)))
  }, [productId])
  useEffect(() => void reload().catch((err: unknown) => setError(ipcErrorMessage(err))), [reload, setError])
  const move = (by: number) => {
    setRemoving(false)
    setIndex((i) => Math.max(0, Math.min(i + by, codes.length - 1)))
  }
  return { codes, index, removing, setRemoving, move, reload }
}

function CodeList({ codes, index, removing }: { codes: ItemBarcode[]; index: number; removing: boolean }) {
  if (codes.length === 0) return <p className="rounded-xl bg-slate-50 px-4 py-3 text-slate-500">No barcode yet</p>
  return (
    <ul className="space-y-1">
      {codes.map((c, i) => (
        <li key={c.barcode} className={`flex items-center justify-between rounded-xl px-4 py-2 ${i === index ? "bg-amber-50 outline-2 -outline-offset-2 outline-amber-400" : "bg-slate-50"}`}>
          <span className="font-mono text-lg">{c.barcode}</span>
          <span className="text-sm text-slate-500">
            {i === index && removing ? <span className="font-semibold text-red-600">Delete again to remove</span> : `${c.main ? "Main" : "Extra"}${c.fromMartly ? ", from Martly" : ", added here"}${i === index && !c.fromMartly ? " · Delete removes" : ""}`}
          </span>
        </li>
      ))}
    </ul>
  )
}
